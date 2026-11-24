import { pickBestVoiceIndexForGender, sanitizeTextForSpeech } from './studioLogic';
import {
  getBundledHumanVoiceAssetUrl,
  getNativeBridge,
  pickBestOfflineNepaliVoice,
  readCachedOfflineVoiceAudio,
  splitSpeechClauses,
  writeCachedOfflineVoiceAudio,
} from './deviceCompanion';
import { isMaleVoiceName } from './aiPersonalization';
import { resolveApiUrl } from './serverConnection';

let activeAudioEl: HTMLAudioElement | null = null;
let activeBlobUrl: string | null = null;
let mediaSessionPrimed = false;
let lockedFallbackVoiceURI: { female?: string; male?: string } = {};
const ttsCache = new Map<string, string>();
const pendingTtsFetches = new Map<string, Promise<string | null>>();

function setMediaPlaybackAudioSession() {
  if (typeof navigator === 'undefined') return;
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // ignore unsupported AudioSession API
  }
}

// Minimal valid 44-byte silent PCM WAV to unlock STREAM_MUSIC playback inside user tap gestures on Android/iOS
const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : 'audio/wav';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

function releaseActiveBlobUrl() {
  if (activeBlobUrl) {
    try {
      URL.revokeObjectURL(activeBlobUrl);
    } catch {
      // ignore
    }
    activeBlobUrl = null;
  }
}

/**
 * Must be called inside a user gesture (Mic/Orb tap) so mobile Chrome unlocks
 * HTML5 Media Audio (STREAM_MUSIC) for async TTS replies instead of Call Audio.
 */
export function primeMediaAudio() {
  if (typeof window === 'undefined') return;
  try {
    setMediaPlaybackAudioSession();
    if (!activeAudioEl) {
      activeAudioEl = new Audio();
      activeAudioEl.preload = 'auto';
      activeAudioEl.setAttribute('playsinline', '');
      (activeAudioEl as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    }
    if ('mediaSession' in navigator && !mediaSessionPrimed) {
      mediaSessionPrimed = true;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'ROSHNI Voice Assistant',
        artist: 'BHARAT PUN MAGAR · BHAPUMA',
        album: 'ROSHNI Media Audio',
      });
    }
    // Unlock audio element synchronously inside gesture without audible output
    if (!activeAudioEl.src || activeAudioEl.paused) {
      activeAudioEl.volume = 0;
      activeAudioEl.src = SILENT_WAV_DATA_URL;
      const playPromise = activeAudioEl.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (activeAudioEl && activeAudioEl.src === SILENT_WAV_DATA_URL) {
              activeAudioEl.pause();
              activeAudioEl.currentTime = 0;
              activeAudioEl.volume = 1;
            }
          })
          .catch(() => {
            if (activeAudioEl) activeAudioEl.volume = 1;
          });
      }
    }
  } catch {
    // ignore unsupported MediaSession or Audio playback restrictions
  }
}

export function stopMediaAudio() {
  try {
    if (activeAudioEl) {
      activeAudioEl.onended = null;
      activeAudioEl.onerror = null;
      activeAudioEl.pause();
      activeAudioEl.removeAttribute('src');
    }
    releaseActiveBlobUrl();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    try {
      getNativeBridge()?.stopTts?.();
    } catch {
      // ignore
    }
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
  } catch {
    // ignore
  }
}

async function fetchTtsAudioDataUrl(
  spoken: string,
  chosenVoice: string,
  styleOverride?: string
): Promise<string | null> {
  const cacheKey = `${chosenVoice}:${spoken}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) return cached;

  const persisted = await readCachedOfflineVoiceAudio(spoken, chosenVoice);
  if (persisted) {
    ttsCache.set(cacheKey, persisted);
    return persisted;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const existingPromise = pendingTtsFetches.get(cacheKey);
  if (existingPromise) return existingPromise;

  const isMale = isMaleVoiceName(chosenVoice);
  const defaultStyle = isMale
    ? 'Steady, warm, natural adult male voice with consistent human timbre, soft breath, and clear conversational tone.'
    : 'Steady, warm, natural young woman voice (ROSHNI) with consistent human timbre, soft breath, and gentle conversational clarity.';

  const promise = (async (): Promise<string | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(resolveApiUrl('/api/ai/tts'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: spoken,
            voiceName: chosenVoice,
            style: styleOverride || defaultStyle,
          }),
        });
        window.clearTimeout(timeoutId);
        if (!res.ok) {
          if (res.status === 404 || res.status === 401 || res.status === 403) {
            break;
          }
          continue;
        }
        const data = await res.json();
        if (res.ok && data?.audioDataUrl) {
          if (ttsCache.size >= 24) {
            const oldest = ttsCache.keys().next().value;
            if (oldest) ttsCache.delete(oldest);
          }
          ttsCache.set(cacheKey, data.audioDataUrl);
          if (spoken.length <= 260) {
            void writeCachedOfflineVoiceAudio(spoken, chosenVoice, data.audioDataUrl as string);
          }
          return data.audioDataUrl as string;
        }
        if (res.ok && data?.fallback) {
          break;
        }
      } catch {
        window.clearTimeout(timeoutId);
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 180));
        }
      }
    }
    return null;
  })().finally(() => {
    pendingTtsFetches.delete(cacheKey);
  });

  pendingTtsFetches.set(cacheKey, promise);
  return promise;
}

/**
 * Pre-warms realistic female English voice cues ("Mic activated" / "Mic deactivated")
 * so activation and deactivation speak instantaneously over Media Sound.
 */
export function preloadVoiceCues(voiceName = 'Aoede') {
  if (typeof window === 'undefined') return;
  const chosenVoice = voiceName || 'Aoede';
  const cueStyle = isMaleVoiceName(chosenVoice)
    ? 'Clear, natural, confident adult male voice speaking crisp English cleanly.'
    : 'Clear, natural, warm young woman voice speaking crisp English cleanly.';
  for (const phrase of ['Mic activated', 'Mic deactivated']) {
    const lsKey = `roshni_cue_v1:${chosenVoice}:${phrase}`;
    try {
      const saved = localStorage.getItem(lsKey);
      if (saved && saved.startsWith('data:audio/')) {
        ttsCache.set(`${chosenVoice}:${phrase}`, saved);
        continue;
      }
    } catch {
      // ignore storage errors
    }
    void fetchTtsAudioDataUrl(phrase, chosenVoice, cueStyle).then((url) => {
      if (url) {
        try {
          localStorage.setItem(lsKey, url);
        } catch {
          // ignore quota errors
        }
      }
    });
  }
}

export async function playVoiceCue(phrase: string, voiceName = 'Aoede'): Promise<void> {
  if (!phrase.trim()) return;
  const chosenVoice = voiceName || 'Aoede';
  const gender: 'female' | 'male' = isMaleVoiceName(chosenVoice) ? 'male' : 'female';
  const bundledUrl = getBundledHumanVoiceAssetUrl(phrase, gender);
  if (bundledUrl) {
    await playAudioDataUrlOverMedia(bundledUrl);
    return;
  }

  const cueStyle =
    gender === 'male'
      ? 'Clear, natural, confident adult male voice speaking crisp English cleanly.'
      : 'Clear, natural, warm young woman voice speaking crisp English cleanly.';
  const lsKey = `roshni_cue_v1:${chosenVoice}:${phrase}`;

  let audioUrl = ttsCache.get(`${chosenVoice}:${phrase}`) ?? null;
  if (!audioUrl) {
    try {
      const saved = localStorage.getItem(lsKey);
      if (saved && saved.startsWith('data:audio/')) {
        audioUrl = saved;
        ttsCache.set(`${chosenVoice}:${phrase}`, saved);
      }
    } catch {
      // ignore storage errors
    }
  }

  if (!audioUrl) {
    audioUrl = await fetchTtsAudioDataUrl(phrase, chosenVoice, cueStyle);
    if (audioUrl) {
      try {
        localStorage.setItem(lsKey, audioUrl);
      } catch {
        // ignore quota errors
      }
    }
  }

  if (audioUrl) {
    await playAudioDataUrlOverMedia(audioUrl);
    return;
  }

  await speakFallback(phrase, gender, 'en-US');
}

async function getSpeechSynthesisVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return existing;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(window.speechSynthesis.getVoices()), 500);
    window.speechSynthesis.onvoiceschanged = () => {
      window.clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices());
    };
  });
}

/**
 * Plays consistent realistic female TTS audio over Media Sound (STREAM_MUSIC) channel.
 * Retries Gemini TTS once before falling back so voice timbre stays consistent.
 */
export async function playRoshniVoice(params: {
  text: string;
  voiceName?: string;
  onAudioUrl?: (url: string) => void;
}): Promise<void> {
  const spoken = sanitizeTextForSpeech(params.text).slice(0, 420);
  if (!spoken) return;

  const chosenVoice = params.voiceName || 'Aoede';
  const gender: 'female' | 'male' = isMaleVoiceName(chosenVoice) ? 'male' : 'female';

  stopMediaAudio();

  const bundledUrl = getBundledHumanVoiceAssetUrl(spoken, gender);
  if (bundledUrl) {
    params.onAudioUrl?.(bundledUrl);
    await playAudioDataUrlOverMedia(bundledUrl);
    return;
  }

  const audioDataUrl = await fetchTtsAudioDataUrl(spoken, chosenVoice);
  if (audioDataUrl) {
    params.onAudioUrl?.(audioDataUrl);
    await playAudioDataUrlOverMedia(audioDataUrl);
    return;
  }

  await speakFallback(spoken, gender);
}

export async function playAudioDataUrlOverMedia(audioDataUrl: string): Promise<void> {
  if (typeof window === 'undefined') return;
  setMediaPlaybackAudioSession();
  const audio = activeAudioEl || new Audio();
  activeAudioEl = audio;
  audio.onended = null;
  audio.onerror = null;
  audio.pause();
  releaseActiveBlobUrl();
  audio.volume = 1;
  audio.muted = false;
  audio.setAttribute('playsinline', '');
  (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;

  const blobUrl = dataUrlToBlobUrl(audioDataUrl);
  activeBlobUrl = blobUrl;
  const srcToPlay = blobUrl || audioDataUrl;

  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'ROSHNI Voice',
        artist: 'BHARAT PUN MAGAR · BHAPUMA',
        album: 'ROSHNI Media Audio',
      });
      navigator.mediaSession.playbackState = 'playing';
    } catch {
      // ignore
    }
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      releaseActiveBlobUrl();
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'none';
        } catch {
          // ignore
        }
      }
      resolve();
    };

    audio.onended = finish;
    audio.onerror = finish;
    audio.src = srcToPlay;
    audio.currentTime = 0;
    audio.play().catch(finish);
  });
}

async function speakFallback(
  spoken: string,
  gender: 'female' | 'male' = 'female',
  langHint = 'ne-NP'
): Promise<void> {
  const isNepaliOrHindi = /[\u0900-\u097F]/.test(spoken) || /^ne|^hi/i.test(langHint);

  // Inside Android APK WebView, route fallback speech to native TextToSpeech (which uses Google Neural voices online + high-quality local voices offline)
  const nativeBridge = getNativeBridge();
  if (nativeBridge) {
    try {
      const invoked =
        isNepaliOrHindi && nativeBridge.speakNepali
          ? (nativeBridge.speakNepali(spoken), true)
          : !isNepaliOrHindi && nativeBridge.speakEnglish
            ? (nativeBridge.speakEnglish(spoken), true)
            : nativeBridge.speakNepali
              ? (nativeBridge.speakNepali(spoken), true)
              : false;
      if (invoked) {
        const estimatedMs = Math.min(12000, Math.max(950, spoken.length * 72));
        if (typeof nativeBridge.isTtsSpeaking === 'function') {
          await new Promise((r) => window.setTimeout(r, 260));
          const deadline = Date.now() + Math.max(estimatedMs, 2500);
          while (Date.now() < deadline && nativeBridge.isTtsSpeaking()) {
            await new Promise((r) => window.setTimeout(r, 180));
          }
        } else {
          await new Promise((r) => window.setTimeout(r, estimatedMs));
        }
        return;
      }
    } catch {
      // fall through to Web SpeechSynthesis
    }
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const voices = await getSpeechSynthesisVoices();
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  let chosenVoice: SpeechSynthesisVoice | undefined;

  if (langHint.startsWith('en') && !/[\u0900-\u097F]/.test(spoken)) {
    const matcher =
      gender === 'male'
        ? /male|david|mark|daniel|alex|george|google/i
        : /female|aria|jenny|samantha|zira|natural|google/i;
    chosenVoice =
      (isOnline
        ? voices.find(
            (v) =>
              /^en/i.test(v.lang) &&
              /neural|natural|online|google/i.test(v.name) &&
              matcher.test(v.name)
          )
        : undefined) ||
      voices.find((v) => /^en/i.test(v.lang) && v.localService !== false && matcher.test(v.name)) ||
      voices.find((v) => /^en/i.test(v.lang) && matcher.test(v.name));
  } else if (isNepaliOrHindi) {
    chosenVoice =
      (isOnline
        ? voices.find(
            (v) =>
              /^(ne|hi)/i.test(v.lang) && /neural|natural|online|google/i.test(v.name)
          )
        : undefined) || pickBestOfflineNepaliVoice(voices, gender);
  }

  const lockedUri = lockedFallbackVoiceURI[gender];
  if (!chosenVoice && lockedUri) {
    chosenVoice = voices.find((v) => v.voiceURI === lockedUri);
  }
  if (!chosenVoice) {
    const idx = pickBestVoiceIndexForGender(voices, gender);
    chosenVoice = idx >= 0 ? voices[idx] : undefined;
    if (chosenVoice?.voiceURI && !langHint.startsWith('en')) {
      lockedFallbackVoiceURI[gender] = chosenVoice.voiceURI;
    }
  }

  const clauses = splitSpeechClauses(spoken);
  const items = clauses.length > 0 ? clauses : [{ text: spoken, pauseAfterMs: 0 }];
  const resolvedLang = chosenVoice?.lang || (isNepaliOrHindi ? 'ne-NP' : langHint);

  for (let idx = 0; idx < items.length; idx++) {
    const clause = items[idx];
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const utter = new SpeechSynthesisUtterance(clause.text);
      if (chosenVoice) {
        utter.voice = chosenVoice;
      }
      utter.lang = resolvedLang;
      utter.pitch = gender === 'male' ? 0.94 : idx === 0 ? 1.04 : 1.01;
      utter.rate = isNepaliOrHindi ? 0.92 : 0.98;
      utter.volume = 1;
      utter.onend = finish;
      utter.onerror = finish;
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utter);
      window.setTimeout(finish, 12000);
    });
    if (clause.pauseAfterMs > 0) {
      await new Promise((r) => window.setTimeout(r, clause.pauseAfterMs));
    }
  }
}
