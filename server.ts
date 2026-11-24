import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import {
  adaptGenerateConfigForModel,
  detectVoiceStudioIntent,
  enforceHonorificNepali,
  ensureWavAudioDataUrl,
  getTextModelCandidates,
  mapPrebuiltTtsVoiceName,
  pcm24kToWavBytes,
  PRIMARY_GEMINI_TEXT_MODEL,
} from './src/utils/studioLogic';
import {
  consumeAiUsageOrReject,
  registerLicenseRoutes,
  requireActiveSubscriptionOrReject,
  requirePremiumFeaturesOrReject,
  resolveRequestIdentity,
} from './server/licenseEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (
    origin &&
    (origin === 'https://localhost' ||
      origin === 'https://bhapuma.app.local' ||
      origin === 'http://localhost:3000' ||
      /^https:\/\/[a-z0-9.-]+$/i.test(origin))
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Roshni-Device, X-Roshni-Device-Label'
    );
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use(express.json({ limit: '25mb' }));

function getAiClient(apiVersion: 'v1' | 'v1beta' | 'v1alpha' = 'v1beta'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_~#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatGeminiError(err: unknown, fallback = 'AI request failed'): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw);
    const msg = parsed?.error?.message;
    if (typeof msg === 'string' && msg.trim()) {
      return msg.split('\n')[0];
    }
  } catch {
    // not JSON
  }
  return raw;
}

let primaryFlashCooldownUntil = 0;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timeout (UNAVAILABLE)`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
  fallbackTimeoutMs = 20000
) {
  const models = getTextModelCandidates(Date.now() < primaryFlashCooldownUntil, fallbackTimeoutMs);

  let lastErr: unknown;
  for (const { id: model, ms } of models) {
    try {
      const adaptedConfig = adaptGenerateConfigForModel(
        model,
        params.config as Record<string, unknown> | undefined
      );
      return await withTimeout(
        ai.models.generateContent({
          ...params,
          model,
          ...(adaptedConfig ? { config: adaptedConfig as typeof params.config } : {}),
        }),
        ms,
        model
      );
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : '';
      if (/404|NOT_FOUND|429|503|500|RESOURCE_EXHAUSTED|UNAVAILABLE|quota|high demand|overloaded|timeout/i.test(msg)) {
        if (model === PRIMARY_GEMINI_TEXT_MODEL) {
          primaryFlashCooldownUntil = Date.now() + 10 * 60 * 1000;
        }
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function extractJsonBlock(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      return JSON.parse(fenced[1].trim());
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Could not parse structured JSON from model output');
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'ROSHNI',
    brand: 'BHAPUMA',
    creator: 'BHARAT PUN MAGAR',
    model: PRIMARY_GEMINI_TEXT_MODEL,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

registerLicenseRoutes(app);

function buildRoshniSystemInstruction(params: {
  userName?: string;
  language?: string;
  persona?: string;
  rules?: string[];
  voiceMode?: boolean;
  assistantName?: string;
  aiGender?: 'female' | 'male';
}) {
  const userName = String(params.userName || 'Boss');
  const language = String(params.language || 'Nepali + Hinglish');
  const persona = String(params.persona || 'Friendly');
  const aiGender: 'female' | 'male' = params.aiGender === 'male' ? 'male' : 'female';
  const assistantName =
    String(params.assistantName || (aiGender === 'male' ? 'ROSHAN' : 'ROSHNI')).trim() ||
    (aiGender === 'male' ? 'ROSHAN' : 'ROSHNI');
  const rulesList =
    Array.isArray(params.rules) && params.rules.length > 0
      ? `\nUser's custom rules (always follow unless unsafe):\n${params.rules.map((r, i) => `${i + 1}. ${r}`).join('\n')}`
      : '';
  const voiceModeGuidance = params.voiceMode
    ? `\nVoice conversation mode is ON: Reply naturally in 1 to 2 warm, concise spoken sentences directly like a real human (no markdown asterisks, hashtags, bullet symbols, or emojis) so your realistic ${aiGender} voice sounds lifelike.`
    : '';

  return `You are ${assistantName}, a warm, empathetic, realistic ${aiGender} AI Assistant and Creation Platform inside BHAPUMA, created by BHARAT PUN MAGAR.
CRITICAL HONORIFIC RULE: Address the user respectfully as "${userName}" (default "Boss") and ALWAYS use the HIGHEST honorific Nepali/Hindi pronouns and polite verb forms: "तपाईं" / "तपाईंको" / "तपाईंलाई" / "हजुर" / "भन्नुहोस्" / "गर्नुहोस्" (or Romanized "Tapai" / "Tapai ko" / "Hajur" / "bhannuhos" / "garnuhos").
STRICTLY FORBIDDEN: NEVER use "तिमी", "तिम्रो", "तिमीलाई", "तँ", "तेरो", "भन न", "गर", "timi", "timro", "timilai", "bhana", "gara", or "dost". Always say "Hajur ${userName}" and "Tapai / तपाईं".
Language preference: ${language}. (Understand Nepali, Hindi, Hinglish, and English naturally; reply clearly in the user's preferred mix without being verbose.)
Persona mode: ${persona}.${voiceModeGuidance}
You have Full Mobile Control capabilities inside BHAPUMA (torch/flashlight, vibration, battery & network status, dark/light mode, Gemini edge border lighting, countdown timers, phone call, SMS, WhatsApp, browser/YouTube search, all 18 creation studios, and system views).${rulesList}`;
}

function mapLiveFemaleVoiceName(requested?: string): 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir' {
  return mapPrebuiltTtsVoiceName(requested);
}

async function generateLiveVoiceWav(
  ai: GoogleGenAI,
  params: {
    prompt: string;
    systemInstruction: string;
    voiceName?: string;
    timeoutMs?: number;
  }
): Promise<{ audioDataUrl: string; text: string } | null> {
  const timeoutMs = params.timeoutMs ?? 6000;
  const pcmChunks: Uint8Array[] = [];
  let transcript = '';
  let sessionRef: { close?: () => void } | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      let finished = false;
      const done = (err?: unknown) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try {
          sessionRef?.close?.();
        } catch {
          // ignore
        }
        if (err) reject(err);
        else resolve();
      };

      const timer = setTimeout(() => {
        if (pcmChunks.length > 0) done();
        else done(new Error('Gemini Live timeout'));
      }, timeoutMs);

      ai.live
        .connect({
          model: 'gemini-3.8-live',
          config: {
            responseModalities: [Modality.AUDIO],
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: mapLiveFemaleVoiceName(params.voiceName) },
              },
            },
            systemInstruction: params.systemInstruction,
          },
          callbacks: {
            onmessage: (msg) => {
              const content = msg.serverContent;
              if (content?.outputTranscription?.text) {
                transcript += content.outputTranscription.text;
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
                }
              }
              if (content?.turnComplete) {
                done();
              }
            },
            onerror: (err) => done(err),
            onclose: () => {
              if (!finished) {
                if (pcmChunks.length > 0) done();
                else done(new Error('Live socket closed early'));
              }
            },
          },
        })
        .then((session) => {
          sessionRef = session;
          session.sendRealtimeInput({ text: params.prompt });
        })
        .catch(done);
    });

    if (pcmChunks.length === 0) return null;
    const wavBytes = pcm24kToWavBytes(pcmChunks);
    const wavBase64 = Buffer.from(wavBytes).toString('base64');
    return {
      audioDataUrl: `data:audio/wav;base64,${wavBase64}`,
      text: enforceHonorificNepali(transcript.trim()),
    };
  } catch {
    return null;
  }
}

// Multi-turn Chat & Voice Assistant endpoint
app.post('/api/ai/chat', async (req, res) => {
  try {
    const identity = await resolveRequestIdentity(req, res);
    const {
      messages = [],
      persona = 'Friendly',
      language = 'Nepali + Hinglish',
      userName = 'Boss',
      rules = [],
      attachment,
      voiceMode = false,
      assistantName = 'ROSHNI',
      aiGender = 'female',
    } = req.body ?? {};

    const gate = consumeAiUsageOrReject(identity, voiceMode ? 'voice' : 'text', voiceMode ? 12 : 20);
    if (!gate.allowed) {
      res.status(gate.statusCode).json({
        code: 'TRIAL_EXPIRED',
        error: gate.error,
        entitlement: gate.entitlement,
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server yet. Add it in Settings > Secrets.',
      });
      return;
    }

    const systemInstruction = buildRoshniSystemInstruction({
      userName,
      language,
      persona,
      rules,
      voiceMode: Boolean(voiceMode),
      assistantName,
      aiGender: aiGender === 'male' ? 'male' : 'female',
    });

    const contents = (Array.isArray(messages) ? messages : []).map((m: { role: string; text: string }, idx: number, arr: Array<{ role: string; text: string }>) => {
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        { text: String(m.text ?? '') },
      ];
      if (idx === arr.length - 1 && attachment?.data && attachment?.mimeType) {
        parts.unshift({
          inlineData: {
            mimeType: String(attachment.mimeType),
            data: String(attachment.data),
          },
        });
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const response = await generateWithFallback(
      ai,
      {
        contents: contents.length > 0 ? contents : [{ role: 'user', parts: [{ text: 'Namaste ROSHNI' }] }],
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: voiceMode ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
        },
      },
      18000
    );

    res.json({
      text: enforceHonorificNepali(response.text ?? `Hajur ${userName}, ma taiyaar chhu.`),
      entitlement: gate.entitlement,
    });
  } catch (err) {
    res.status(500).json({ error: formatGeminiError(err, 'Chat generation failed') });
  }
});

// Single-step fast Voice Turn endpoint (Gemini Live direct audio first -> ultra-fast Flash Lite + TTS fallback)
app.post('/api/ai/voice-turn', async (req, res) => {
  try {
    const identity = await resolveRequestIdentity(req, res);
    const gate = consumeAiUsageOrReject(identity, 'voice', 12);
    if (!gate.allowed) {
      res.status(gate.statusCode).json({
        code: 'TRIAL_EXPIRED',
        error: gate.error,
        entitlement: gate.entitlement,
      });
      return;
    }

    const ai = getAiClient('v1beta');
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server yet.',
      });
      return;
    }

    const {
      prompt = '',
      history = [],
      persona = 'Friendly',
      language = 'Nepali + Hinglish',
      userName = 'Boss',
      rules = [],
      voiceName = 'Aoede',
      assistantName = 'ROSHNI',
      aiGender = 'female',
    } = req.body ?? {};

    const q = String(prompt).trim();
    if (!q) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }

    const systemInstruction = buildRoshniSystemInstruction({
      userName,
      language,
      persona,
      rules,
      voiceMode: true,
      assistantName,
      aiGender: aiGender === 'male' ? 'male' : 'female',
    });

    const contextSummary = Array.isArray(history) && history.length > 0
      ? `Recent conversation:\n${history
          .slice(-4)
          .map((h: { speaker?: string; text?: string }) => `${h.speaker === 'roshni' ? 'ROSHNI' : userName}: ${h.text}`)
          .join('\n')}\n\n${userName}: ${q}`
      : q;

    // 1) Direct Gemini Live speech-to-audio in 1 turn (no intermediate text-wait)
    const liveResult = await generateLiveVoiceWav(ai, {
      prompt: contextSummary,
      systemInstruction,
      voiceName,
      timeoutMs: 6500,
    });

    if (liveResult?.audioDataUrl) {
      res.json({
        audioDataUrl: liveResult.audioDataUrl,
        text: liveResult.text || '',
        engine: 'gemini-3.8-live',
        entitlement: gate.entitlement,
      });
      return;
    }

    // 2) Fast MINIMAL-thinking text + immediate inline WAV synthesis (single HTTP round-trip)
    const contents = [
      ...(Array.isArray(history) ? history.slice(-6) : []).map((h: { speaker?: string; text?: string }) => ({
        role: h.speaker === 'roshni' ? 'model' : 'user',
        parts: [{ text: String(h.text ?? '') }],
      })),
      { role: 'user', parts: [{ text: q }] },
    ];

    const chatRes = await generateWithFallback(
      ai,
      {
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      },
      12000
    );

    const replyText = enforceHonorificNepali(chatRes.text ?? `Hajur ${userName}, bhannuhos.`);
    const spoken = cleanTextForSpeech(replyText).slice(0, 380);
    const audioDataUrl = await synthesizeBestFemaleWav(ai, spoken, String(voiceName || 'Aoede'));

    res.json({
      text: replyText,
      audioDataUrl: audioDataUrl || undefined,
      fallback: !audioDataUrl,
      engine: PRIMARY_GEMINI_TEXT_MODEL,
      entitlement: gate.entitlement,
    });
  } catch (err) {
    res.status(500).json({ error: formatGeminiError(err, 'Voice turn failed') });
  }
});

// Direct silent-mic audio turn: WAV/WebM audio -> gemini-3.5-transcribe -> intent routing or instant Gemini Live female voice reply
app.post('/api/ai/voice-audio-turn', async (req, res) => {
  try {
    const identity = await resolveRequestIdentity(req, res);
    const gate = consumeAiUsageOrReject(identity, 'voice', 10);
    if (!gate.allowed) {
      res.status(gate.statusCode).json({
        code: 'TRIAL_EXPIRED',
        error: gate.error,
        entitlement: gate.entitlement,
      });
      return;
    }

    const ai = getAiClient('v1beta');
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const {
      audioBase64 = '',
      mimeType = 'audio/wav',
      history = [],
      persona = 'Friendly',
      language = 'Nepali + Hinglish',
      userName = 'Boss',
      rules = [],
      voiceName = 'Aoede',
      assistantName = 'ROSHNI',
      aiGender = 'female',
    } = req.body ?? {};

    if (!audioBase64) {
      res.status(400).json({ error: 'audioBase64 is required' });
      return;
    }

    const transcribeRes = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: String(mimeType),
              data: String(audioBase64),
            },
          },
          {
            text: 'Transcribe ONLY the clearly spoken words in original Nepali, Hindi, Hinglish, or English. If there is only background noise or silence, return an empty string.',
          },
        ],
      },
    });

    const transcript = (transcribeRes.text ?? '').trim();
    if (!transcript) {
      res.json({ empty: true });
      return;
    }

    // If user spoke a local device control / studio launch / stop command, let client execute it immediately
    const intent = detectVoiceStudioIntent(transcript);
    if (intent.kind !== 'chat') {
      res.json({
        transcript,
        isLocalIntent: true,
      });
      return;
    }

    const systemInstruction = buildRoshniSystemInstruction({
      userName,
      language,
      persona,
      rules,
      voiceMode: true,
      assistantName,
      aiGender: aiGender === 'male' ? 'male' : 'female',
    });

    const contextSummary =
      Array.isArray(history) && history.length > 0
        ? `Recent conversation:\n${history
            .slice(-4)
            .map((h: { speaker?: string; text?: string }) => `${h.speaker === 'roshni' ? 'ROSHNI' : userName}: ${h.text}`)
            .join('\n')}\n\n${userName}: ${transcript}`
        : transcript;

    const liveResult = await generateLiveVoiceWav(ai, {
      prompt: contextSummary,
      systemInstruction,
      voiceName,
      timeoutMs: 6500,
    });

    if (liveResult?.audioDataUrl) {
      res.json({
        transcript,
        audioDataUrl: liveResult.audioDataUrl,
        text: liveResult.text || '',
        engine: 'gemini-3.8-live',
        entitlement: gate.entitlement,
      });
      return;
    }

    const chatRes = await generateWithFallback(
      ai,
      {
        contents: [{ role: 'user', parts: [{ text: transcript }] }],
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      },
      12000
    );

    const replyText = enforceHonorificNepali(chatRes.text ?? `Hajur ${userName}, bhannuhos.`);
    const spoken = cleanTextForSpeech(replyText).slice(0, 380);
    const audioDataUrl = await synthesizeBestFemaleWav(ai, spoken, String(voiceName || 'Aoede'));

    res.json({
      transcript,
      text: replyText,
      audioDataUrl: audioDataUrl || undefined,
      fallback: !audioDataUrl,
      engine: PRIMARY_GEMINI_TEXT_MODEL,
      entitlement: gate.entitlement,
    });
  } catch (err) {
    res.status(500).json({ error: formatGeminiError(err, 'Voice audio turn failed') });
  }
});

// Unified Creation Studio generator endpoint (Strictly requires verified 18 Premium Features access)
app.post('/api/ai/studio', async (req, res) => {
  try {
    const identity = await resolveRequestIdentity(req, res);
    if (!requirePremiumFeaturesOrReject(identity, res)) {
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
      });
      return;
    }

    const { studioId, prompt, context } = req.body ?? {};
    if (!studioId || !prompt) {
      res.status(400).json({ error: 'studioId and prompt are required' });
      return;
    }

    let schemaPrompt = '';
    if (studioId === 'android-builder') {
      schemaPrompt = `Generate a complete Android Jetpack Compose project for: "${prompt}".
Return strictly valid JSON with shape:
{
  "appName": "string",
  "packageName": "com.bhapuma.roshni.app",
  "summary": "string",
  "files": [
    { "path": "app/src/main/java/.../MainActivity.kt", "language": "kotlin", "content": "..." },
    { "path": "app/src/main/AndroidManifest.xml", "language": "xml", "content": "..." },
    { "path": "app/build.gradle.kts", "language": "kotlin", "content": "..." }
  ],
  "previewHtml": "A complete standalone responsive HTML5+CSS+JS interactive mobile UI simulation (no external CDNs) matching the Android Material 3 app so users can click buttons and test features inside a phone frame."
}`;
    } else if (studioId === 'website-builder') {
      schemaPrompt = `Build a complete, polished, responsive single-file HTML5 website (inline <style> and <script>, zero external CDN dependencies) for: "${prompt}".
Return strictly valid JSON with shape:
{
  "title": "string",
  "summary": "string",
  "html": "<!doctype html>..."
}`;
    } else if (studioId === 'game-creator') {
      schemaPrompt = `Build an immediately playable HTML5 Canvas 2D or pseudo-3D game (self-contained HTML+CSS+JS with Score/HP HUD, Start button, Restart button, keyboard WASD/Arrow/Space controls AND on-screen mobile touch buttons, zero external assets) for: "${prompt}".
Return strictly valid JSON with shape:
{
  "title": "string",
  "genre": "string",
  "controlsHint": "string",
  "summary": "string",
  "html": "<!doctype html>..."
}`;
    } else if (studioId === 'three-studio' || studioId === 'xr-studio') {
      schemaPrompt = `Design a composite 3D scene specification for Three.js (${studioId === 'xr-studio' ? 'immersive AR/VR spatial experience' : '3D Studio'}) for: "${prompt}".
Use 5 to 12 distinct parts positioned neatly above ground y=0 so nothing floats unintentionally or overlaps awkwardly.
Return strictly valid JSON with shape:
{
  "title": "string",
  "description": "string",
  "background": "#0f172a",
  "groundColor": "#1e293b",
  "parts": [
    {
      "id": "part-1",
      "name": "string",
      "shape": "box" | "sphere" | "cylinder" | "cone" | "torus" | "capsule" | "octahedron" | "ring",
      "position": [0, 1, 0],
      "rotation": [0, 0, 0],
      "scale": [1, 1, 1],
      "color": "#38bdf8",
      "roughness": 0.4,
      "metalness": 0.6,
      "emissive": "#000000",
      "emissiveIntensity": 0,
      "spinSpeed": 0
    }
  ]
}`;
    } else if (studioId === 'image-generator' || studioId === 'design-studio') {
      schemaPrompt = `Create a rich, scalable, production-grade SVG artwork / UI design / logo (viewBox="0 0 800 600", detailed gradients, geometric precision, crisp typography) for: "${prompt}".
Return strictly valid JSON with shape:
{
  "title": "string",
  "style": "string",
  "palette": ["#2563eb", "#0f172a", "#f8fafc", "#38bdf8"],
  "summary": "string",
  "svg": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 800 600\\">...</svg>"
}`;
    } else if (studioId === 'video-creator') {
      schemaPrompt = `Create a 4-scene animated motion-video storyboard for: "${prompt}".
Return strictly valid JSON with shape:
{
  "title": "string",
  "fps": 30,
  "summary": "string",
  "scenes": [
    {
      "headline": "string (max 6 words)",
      "caption": "string (max 14 words)",
      "bgTop": "#0f172a",
      "bgBottom": "#1e3a8a",
      "accent": "#38bdf8",
      "motion": "orbit" | "wave" | "pulse" | "bars",
      "durationSec": 3
    }
  ]
}`;
    } else if (studioId === 'music-creator') {
      schemaPrompt = `Compose a 16-step Web Audio synth track & lyrics for: "${prompt}".
Return strictly valid JSON with shape:
{
  "title": "string",
  "bpm": 112,
  "key": "C minor",
  "waveform": "sawtooth" | "triangle" | "sine" | "square",
  "lyrics": "string (4-8 lines)",
  "summary": "string",
  "melodyMidi": [60, 0, 63, 67, 65, 0, 63, 60, 67, 0, 70, 72, 70, 67, 63, 60],
  "bassMidi": [36, 0, 36, 0, 41, 0, 41, 0, 43, 0, 43, 0, 39, 0, 36, 0],
  "kickSteps": [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
  "snareSteps": [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
  "hihatSteps": [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,1]
}`;
    } else if (studioId === 'code-generator') {
      schemaPrompt = `Generate clean, production-grade code for: "${prompt}". Context: ${JSON.stringify(context ?? {})}.
Return strictly valid JSON with shape:
{
  "title": "string",
  "language": "javascript" | "typescript" | "python" | "html" | "sql" | "kotlin",
  "explanation": "string",
  "code": "string"
}`;
    } else if (studioId === 'database-builder') {
      schemaPrompt = `Design a normalized relational database schema with sample seed rows for: "${prompt}".
Return strictly valid JSON with shape:
{
  "title": "string",
  "summary": "string",
  "tables": [
    {
      "name": "table_name",
      "columns": [
        { "name": "id", "type": "SERIAL", "primaryKey": true, "nullable": false },
        { "name": "name", "type": "TEXT", "nullable": false }
      ],
      "rows": [
        { "id": 1, "name": "Sample" }
      ]
    }
  ]
}`;
    } else if (studioId === 'workspace-tools') {
      schemaPrompt = `Generate Google Workspace productivity content for: "${prompt}". Context: ${JSON.stringify(context ?? {})}.
Return strictly valid JSON with shape:
{
  "tool": "docs" | "sheets" | "slides" | "gmail" | "calendar",
  "title": "string",
  "docMarkdown": "string (if docs)",
  "emailSubject": "string (if gmail)",
  "emailBody": "string (if gmail)",
  "slides": [{ "title": "string", "bullets": ["string"] }],
  "eventTitle": "string (if calendar)",
  "eventDate": "2026-11-15T10:00",
  "sheetRows": [["Item", "Qty", "Price", "Total"], ["Node", "2", "50", "=B2*C2"]],
  "summary": "string"
}`;
    } else {
      schemaPrompt = `Respond helpfully to "${prompt}" for studio "${studioId}". Return JSON { "title": "string", "summary": "string", "content": "string" }.`;
    }

    const response = await generateWithFallback(ai, {
      contents: schemaPrompt,
      config: {
        responseMimeType: 'application/json',
        systemInstruction:
          'You are ROSHNI AI Studio Engine by BHARAT PUN MAGAR (BHAPUMA). Always return strictly valid JSON matching the requested schema.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const parsed = extractJsonBlock(response.text ?? '{}');
    res.json({ result: parsed });
  } catch (err) {
    res.status(500).json({ error: formatGeminiError(err, 'Studio generation failed') });
  }
});

// Google Maps Grounding endpoint (18 Premium Features Studio #3)
app.post('/api/ai/maps', async (req, res) => {
  try {
    const identity = await resolveRequestIdentity(req, res);
    if (!requirePremiumFeaturesOrReject(identity, res)) {
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const { query, latLng } = req.body ?? {};
    if (!query) {
      res.status(400).json({ error: 'query is required' });
      return;
    }

    const response = await generateWithFallback(ai, {
      contents: `Find places, coordinates, and helpful route/visit notes for: ${query}`,
      config: {
        tools: [{ googleMaps: {} }],
        ...(latLng?.latitude && latLng?.longitude
          ? {
              toolConfig: {
                retrievalConfig: {
                  latLng: {
                    latitude: Number(latLng.latitude),
                    longitude: Number(latLng.longitude),
                  },
                },
              },
            }
          : {}),
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const places = chunks
      .filter((c) => c.maps)
      .map((c) => ({
        title: c.maps?.title ?? 'Place',
        uri: c.maps?.uri ?? '',
        snippets:
          c.maps?.placeAnswerSources?.reviewSnippets?.map((s) => s.review ?? '').filter(Boolean) ?? [],
      }));

    res.json({
      text: response.text ?? '',
      places,
    });
  } catch (err) {
    res.status(500).json({ error: formatGeminiError(err, 'Maps grounding failed') });
  }
});

// Deep Research Grounding endpoint (Studio #18 gated behind 18 Premium Features; Core Browser/Markets gated behind Subscription Plan)
app.post('/api/ai/research', async (req, res) => {
  try {
    const identity = await resolveRequestIdentity(req, res);
    const { query, urls = [], source } = req.body ?? {};
    if (source === 'core_browser' || source === 'core_markets') {
      if (!requireActiveSubscriptionOrReject(identity, res)) {
        return;
      }
      const gate = consumeAiUsageOrReject(identity, 'text', 15);
      if (!gate.allowed) {
        res.status(gate.statusCode).json({ code: 'TRIAL_EXPIRED', error: gate.error, entitlement: gate.entitlement });
        return;
      }
    } else {
      if (!requirePremiumFeaturesOrReject(identity, res)) {
        return;
      }
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    if (!query) {
      res.status(400).json({ error: 'query is required' });
      return;
    }

    const validUrls = (Array.isArray(urls) ? urls : [])
      .map((u: string) => String(u).trim())
      .filter((u: string) => /^https?:\/\//i.test(u))
      .slice(0, 10);

    const tools: Array<Record<string, unknown>> = [{ googleSearch: {} }];
    if (validUrls.length > 0) {
      tools.push({ urlContext: {} });
    }

    const promptText =
      validUrls.length > 0
        ? `Research "${query}" thoroughly using web search and these URLs: ${validUrls.join(', ')}. Provide an executive summary, key findings, and actionable takeaways.`
        : `Research "${query}" thoroughly using web search. Provide an executive summary, key findings, and actionable takeaways.`;

    const response = await generateWithFallback(ai, {
      contents: promptText,
      config: {
        tools,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources = chunks
      .filter((c) => c.web?.uri)
      .map((c) => ({
        title: c.web?.title ?? c.web?.uri ?? 'Source',
        uri: c.web?.uri ?? '',
      }));

    res.json({
      text: response.text ?? '',
      sources,
    });
  } catch (err) {
    res.status(500).json({ error: formatGeminiError(err, 'Research failed') });
  }
});

// Multimodal File & Vision Scanner Analysis (Studio #16 gated behind 18 Premium Features; Core Scan gated via subscription/trial)
app.post('/api/ai/analyze-file', async (req, res) => {
  try {
    const identity = await resolveRequestIdentity(req, res);
    const { fileName, mimeType, base64Data, textContent, prompt, source } = req.body ?? {};
    if (source !== 'core_scan') {
      if (!requirePremiumFeaturesOrReject(identity, res)) {
        return;
      }
    } else {
      const gate = consumeAiUsageOrReject(identity, 'text', 15);
      if (!gate.allowed) {
        res.status(gate.statusCode).json({ code: 'TRIAL_EXPIRED', error: gate.error, entitlement: gate.entitlement });
        return;
      }
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const userQuestion = prompt || 'Analyze this file in detail, extract key insights, structure, and any actionable recommendations.';

    const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
    if (base64Data && mimeType) {
      parts.push({
        inlineData: {
          mimeType: String(mimeType),
          data: String(base64Data),
        },
      });
    }
    if (textContent) {
      parts.push({
        text: `File: ${fileName ?? 'document'}\n\n${String(textContent).slice(0, 60000)}`,
      });
    }
    parts.push({ text: userQuestion });

    const response = await generateWithFallback(ai, {
      contents: { parts },
    });

    res.json({ text: response.text ?? 'Analysis complete.' });
  } catch (err) {
    res.status(500).json({ error: formatGeminiError(err, 'File analysis failed') });
  }
});

const ttsServerCache = new Map<string, string>();
let ttsLiteCooldownUntil = 0;

function cacheTtsAudio(key: string, dataUrl: string) {
  if (ttsServerCache.size >= 60) {
    const oldestKey = ttsServerCache.keys().next().value;
    if (oldestKey) ttsServerCache.delete(oldestKey);
  }
  ttsServerCache.set(key, dataUrl);
}

async function generateSingleSpeakerTts(
  ai: GoogleGenAI,
  model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts',
  spokenText: string,
  voiceName: string,
  style: string
): Promise<{ data: string; mimeType?: string } | undefined> {
  const validVoice = mapPrebuiltTtsVoiceName(voiceName);
  const extractAudio = (
    res: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>>
  ): { data: string; mimeType?: string } | undefined => {
    for (const part of res.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        return {
          data: part.inlineData.data,
          mimeType: part.inlineData.mimeType,
        };
      }
    }
    return undefined;
  };

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: spokenText,
              speechMetadata: { style },
            },
          ],
        },
      ],
      config: {
        seed: 4242,
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: validVoice },
          },
        },
      },
    });
    return extractAudio(response);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
      throw err;
    }
    // Retry same model without optional speechMetadata/seed if rejected as invalid argument
    const fallbackRes = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [{ text: spokenText }],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: validVoice },
          },
        },
      },
    });
    return extractAudio(fallbackRes);
  }
}

let ttsFlashCooldownUntil = 0;

async function synthesizeBestFemaleWav(
  ai: GoogleGenAI,
  spokenText: string,
  selectedVoice = 'Aoede',
  styleHint?: string
): Promise<string | null> {
  const isMaleVoice = selectedVoice === 'Puck' || selectedVoice === 'Fenrir' || selectedVoice === 'Charon';
  const normalizedVoice = mapPrebuiltTtsVoiceName(selectedVoice);
  const consistentStyle =
    styleHint ||
    (isMaleVoice
      ? 'Steady, warm, natural adult male voice with consistent human timbre, soft breath, and clear conversational clarity.'
      : 'Steady, warm, natural young woman voice (ROSHNI) with consistent human timbre, soft breath, and gentle conversational clarity.');
  const cacheKey = `${normalizedVoice}:${spokenText}`;
  const cached = ttsServerCache.get(cacheKey);
  if (cached) return cached;

  let inlineAudio: { data: string; mimeType?: string } | undefined;

  if (Date.now() >= ttsLiteCooldownUntil) {
    try {
      inlineAudio = await generateSingleSpeakerTts(
        ai,
        'gemini-3.8-flash-lite-tts',
        spokenText,
        normalizedVoice,
        consistentStyle
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        ttsLiteCooldownUntil = Date.now() + 10 * 60 * 1000;
      }
    }
  }

  if (!inlineAudio && Date.now() >= ttsFlashCooldownUntil) {
    try {
      inlineAudio = await generateSingleSpeakerTts(
        ai,
        'gemini-3.8-flash-tts',
        spokenText,
        normalizedVoice,
        consistentStyle
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        ttsFlashCooldownUntil = Date.now() + 10 * 60 * 1000;
      }
    }
  }

  if (inlineAudio?.data) {
    const audioDataUrl = ensureWavAudioDataUrl(inlineAudio.data, inlineAudio.mimeType);
    cacheTtsAudio(cacheKey, audioDataUrl);
    return audioDataUrl;
  }

  // Fallback via Gemini Live Audio model for natural human voice instead of robotic OS speech
  const liveWav = await generateLiveVoiceWav(ai, {
    prompt: `Speak this exact line naturally in a warm realistic ${isMaleVoice ? 'male' : 'female'} voice without adding extra words: "${spokenText}"`,
    systemInstruction: `You are a voice narrator. Read only the exact text inside quotes warmly and naturally in a realistic ${isMaleVoice ? 'adult male' : 'young woman'} voice.`,
    voiceName: normalizedVoice,
    timeoutMs: 5500,
  });

  if (liveWav?.audioDataUrl) {
    cacheTtsAudio(cacheKey, liveWav.audioDataUrl);
    return liveWav.audioDataUrl;
  }

  return null;
}

// Text-to-Speech endpoint (Studio TTS dual-speaker / isStudio gated behind 18 Premium Features; Chat voice playback uses subscription/trial)
app.post('/api/ai/tts', async (req, res) => {
  try {
    const {
      text,
      voiceName = 'Aoede',
      dualSpeaker,
      style,
      isStudio,
    } = req.body ?? {};

    if (isStudio || dualSpeaker?.speakerA) {
      const identity = await resolveRequestIdentity(req, res);
      if (!requirePremiumFeaturesOrReject(identity, res)) {
        return;
      }
    }

    const ai = getAiClient('v1beta');
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }
    const spokenText = cleanTextForSpeech(String(text ?? ''));
    if (!spokenText) {
      res.status(400).json({ error: 'text is required' });
      return;
    }

    if (dualSpeaker?.speakerA && dualSpeaker?.speakerB) {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${dualSpeaker.speakerA}: ${cleanTextForSpeech(dualSpeaker.lineA)}`,
                speechMetadata: { speaker: dualSpeaker.speakerA, style: 'Warm, realistic female host' },
              },
              {
                text: `${dualSpeaker.speakerB}: ${cleanTextForSpeech(dualSpeaker.lineB)}`,
                speechMetadata: { speaker: dualSpeaker.speakerB, style: 'Crisp, articulate co-host' },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                {
                  speaker: dualSpeaker.speakerA,
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: mapPrebuiltTtsVoiceName(dualSpeaker.voiceA ?? 'Aoede') },
                  },
                },
                {
                  speaker: dualSpeaker.speakerB,
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: mapPrebuiltTtsVoiceName(dualSpeaker.voiceB ?? 'Puck') },
                  },
                },
              ],
            },
          },
        },
      });

      const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (!inline?.data) {
        res.status(502).json({ error: 'TTS model returned no audio data' });
        return;
      }
      res.json({ audioDataUrl: ensureWavAudioDataUrl(inline.data, inline.mimeType) });
      return;
    }

    const selectedVoice = String(voiceName || 'Aoede');
    const styleHint = typeof style === 'string' && style.trim() ? style.trim() : undefined;
    const audioDataUrl = await synthesizeBestFemaleWav(ai, spokenText, selectedVoice, styleHint);
    if (!audioDataUrl) {
      res.json({ fallback: true, reason: 'quota' });
      return;
    }
    res.json({ audioDataUrl });
  } catch (err) {
    const message = formatGeminiError(err, 'TTS generation failed');
    res.status(500).json({ error: message });
  }
});

// Audio Transcription endpoint
app.post('/api/ai/transcribe', async (req, res) => {
  try {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const { base64Audio, mimeType = 'audio/webm' } = req.body ?? {};
    if (!base64Audio) {
      res.status(400).json({ error: 'base64Audio is required' });
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: String(mimeType),
              data: String(base64Audio),
            },
          },
          { text: 'Transcribe this audio accurately in its original language (Nepali, Hindi, Hinglish, or English).' },
        ],
      },
    });

    res.json({ text: response.text ?? '' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Transcription failed';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT ?? 3000);
  const httpServer = http.createServer(app);
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ROSHNI (BHAPUMA) server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
