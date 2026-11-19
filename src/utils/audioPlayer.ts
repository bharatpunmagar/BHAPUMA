import { pickBestVoiceIndexForGender, sanitizeTextForSpeech } from './studioLogic';
import { isMaleVoiceName } from './aiPersonalization';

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
      try {
        const res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: spoken,
            voiceName: chosenVoice,
            style: styleOverride || defaultStyle,
          }),
        });
        const data = await res.json();
        if (res.ok && data?.audioDataUrl) {
          if (ttsCache.size >= 24) {
            const oldest = ttsCache.keys().next().value;
            if (oldest) ttsCache.delete(oldest);
          }
          ttsCache.set(cacheKey, data.audioDataUrl);
          return data.audioDataUrl as string;
        }
        if (res.ok && data?.fallback) {
          break;
        }
      } catch {
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 200));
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

  stopMediaAudio();

  const audioDataUrl = await fetchTtsAudioDataUrl(spoken, chosenVoice);
  if (audioDataUrl) {
    params.onAudioUrl?.(audioDataUrl);
    await playAudioDataUrlOverMedia(audioDataUrl);
    return;
  }

  await speakFallback(spoken, isMaleVoiceName(chosenVoice) ? 'male' : 'female');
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
  langHint = 'hi-IN'
): Promise<void> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const voices = await getSpeechSynthesisVoices();
  let chosenVoice: SpeechSynthesisVoice | undefined;
  if (langHint.startsWith('en')) {
    const matcher =
      gender === 'male'
        ? /male|david|mark|daniel|alex|george|google/i
        : /female|aria|jenny|samantha|zira|google/i;
    chosenVoice = voices.find((v) => /^en/i.test(v.lang) && matcher.test(v.name));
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

  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const utter = new SpeechSynthesisUtterance(spoken);
    if (chosenVoice) {
      utter.voice = chosenVoice;
      utter.lang = chosenVoice.lang;
    } else {
      utter.lang = langHint;
    }
    utter.pitch = gender === 'male' ? 0.94 : 1.03;
    utter.rate = 0.99;
    utter.volume = 1;
    utter.onend = finish;
    utter.onerror = finish;
    window.speechSynthesis.speak(utter);
    window.setTimeout(finish, 15000);
  });
}
