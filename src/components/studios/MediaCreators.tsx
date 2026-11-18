import { useEffect, useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, Music, Play, Square, Upload } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { StudioShell } from '../StudioShell';

interface SvgArtPayload {
  title: string;
  style: string;
  palette: string[];
  summary: string;
  svg: string;
}

const DEFAULT_SVG_ART: SvgArtPayload = {
  title: 'Himalayan Dawn Crest',
  style: 'Geometric Vector Illustration',
  palette: ['#0f172a', '#2563eb', '#38bdf8', '#fbbf24'],
  summary: 'Editable scalable vector artwork generated locally by ROSHNI Vector Studio.',
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="60%" stop-color="#1e3a8a"/><stop offset="100%" stop-color="#60a5fa"/></linearGradient>
    <radialGradient id="sun" cx="50%" cy="48%" r="30%"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="800" height="600" fill="url(#sky)"/>
  <circle cx="400" cy="285" r="145" fill="url(#sun)"/>
  <circle cx="400" cy="285" r="68" fill="#fef08a"/>
  <path d="M0 440 L170 250 L310 385 L455 205 L615 380 L725 275 L800 355 L800 600 L0 600 Z" fill="#1e293b"/>
  <path d="M0 495 L230 355 L395 470 L565 320 L800 485 L800 600 L0 600 Z" fill="#0f172a"/>
  <text x="40" y="555" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="22" font-weight="700">BHAPUMA · ROSHNI VECTOR</text>
</svg>`,
};

export function ImageGeneratorStudio({
  meta,
  initialPrompt,
  initialPayload,
  onBack,
  onSaveCreation,
  onThinkingChange,
}: {
  meta: StudioMeta;
  initialPrompt?: string;
  initialPayload?: unknown;
  onBack: () => void;
  onSaveCreation: (item: Omit<SavedCreation, 'id' | 'createdAt'>) => void;
  onThinkingChange: (busy: boolean) => void;
}) {
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [art, setArt] = useState<SvgArtPayload>(() =>
    initialPayload ? (initialPayload as SvgArtPayload) : DEFAULT_SVG_ART
  );
  const [mode, setMode] = useState<'vector' | 'photo'>('vector');
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const handleGenerate = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const res = await callStudioApi<SvgArtPayload>('image-generator', q);
      if (res && res.svg) {
        setArt(res);
        setMode('vector');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Artwork generation failed');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !initialPayload && !autoRanRef.current) {
      autoRanRef.current = true;
      handleGenerate(initialPrompt);
    }
  }, [initialPrompt]);

  const exportPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      if (mode === 'photo') {
        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`;
      }
      ctx.drawImage(img, 0, 0, 800, 600);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${art.title.toLowerCase().replace(/\s+/g, '-')}.png`;
      a.click();
    };
    if (mode === 'photo' && photoSrc) {
      img.src = photoSrc;
    } else {
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
    }
  };

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleGenerate}
      loading={loading}
      error={error}
      onBack={onBack}
      notice="Vector & Photo Studio: Generates crisp editable SVG artwork via ROSHNI AI plus a live Canvas photo editor. Cloud raster diffusion models require a billing-enabled key and are disabled here."
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: art.title,
          prompt: prompt || art.title,
          payload: art,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('vector')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                mode === 'vector' ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
              }`}
            >
              AI Vector Art
            </button>
            <button
              type="button"
              onClick={() => setMode('photo')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                mode === 'photo' ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
              }`}
            >
              Photo Filter Editor
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => downloadTextFile(`${art.title.toLowerCase().replace(/\s+/g, '-')}.svg`, art.svg, 'image/svg+xml')}
              className="neu-pill px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export .svg
            </button>
            <button
              type="button"
              onClick={exportPng}
              className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Export .png
            </button>
          </div>
        </div>

        {mode === 'vector' ? (
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 flex justify-center">
            <div className="w-full max-w-2xl" dangerouslySetInnerHTML={{ __html: art.svg }} />
          </div>
        ) : (
          <div className="space-y-4">
            <label className="neu-pill inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer text-slate-800 dark:text-slate-100">
              <Upload className="w-4 h-4 text-blue-600" />
              Upload Photo to Edit
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setPhotoSrc(String(reader.result));
                  reader.readAsDataURL(file);
                }}
              />
            </label>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="neu-inset rounded-2xl p-3 text-xs space-y-1">
                <span>Brightness ({brightness}%)</span>
                <input type="range" min={40} max={180} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full" />
              </label>
              <label className="neu-inset rounded-2xl p-3 text-xs space-y-1">
                <span>Contrast ({contrast}%)</span>
                <input type="range" min={40} max={180} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full" />
              </label>
              <label className="neu-inset rounded-2xl p-3 text-xs space-y-1">
                <span>Saturation ({saturate}%)</span>
                <input type="range" min={0} max={200} value={saturate} onChange={(e) => setSaturate(Number(e.target.value))} className="w-full" />
              </label>
            </div>

            <div className="rounded-2xl overflow-hidden bg-slate-950 p-4 flex justify-center min-h-[260px] items-center">
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt="Edited preview"
                  style={{ filter: `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)` }}
                  className="max-h-[380px] rounded-xl object-contain"
                />
              ) : (
                <p className="text-xs text-slate-400">Upload any image above to adjust brightness, contrast, saturation, and export PNG.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </StudioShell>
  );
}

interface VideoScene {
  headline: string;
  caption: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
  motion: 'orbit' | 'wave' | 'pulse' | 'bars';
  durationSec: number;
}

interface VideoPayload {
  title: string;
  fps: number;
  summary: string;
  scenes: VideoScene[];
}

const DEFAULT_VIDEO: VideoPayload = {
  title: 'ROSHNI BHAPUMA Launch Reel',
  fps: 30,
  summary: '4-scene kinetic motion storyboard rendered locally via HTML5 Canvas.',
  scenes: [
    { headline: 'ROSHNI AI Assistant', caption: 'Crafted by BHARAT PUN MAGAR · BHAPUMA', bgTop: '#0f172a', bgBottom: '#1e3a8a', accent: '#38bdf8', motion: 'orbit', durationSec: 2.5 },
    { headline: '18+ Creation Studios', caption: 'Apps, Websites, 3D Worlds, Music & Research', bgTop: '#1e1b4b', bgBottom: '#312e81', accent: '#a78bfa', motion: 'bars', durationSec: 2.5 },
    { headline: 'Voice-First Intelligence', caption: 'Nepali, Hindi & English Commands', bgTop: '#064e3b', bgBottom: '#0f172a', accent: '#34d399', motion: 'wave', durationSec: 2.5 },
    { headline: 'Edge Lighting Active', caption: 'Always Ready Until You Stop', bgTop: '#3b0764', bgBottom: '#0f172a', accent: '#f472b6', motion: 'pulse', durationSec: 2.5 },
  ],
};

export function VideoCreatorStudio({
  meta,
  initialPrompt,
  initialPayload,
  onBack,
  onSaveCreation,
  onThinkingChange,
}: {
  meta: StudioMeta;
  initialPrompt?: string;
  initialPayload?: unknown;
  onBack: () => void;
  onSaveCreation: (item: Omit<SavedCreation, 'id' | 'createdAt'>) => void;
  onThinkingChange: (busy: boolean) => void;
}) {
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [video, setVideo] = useState<VideoPayload>(() =>
    initialPayload ? (initialPayload as VideoPayload) : DEFAULT_VIDEO
  );
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const autoRanRef = useRef(false);

  const handleGenerate = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const res = await callStudioApi<VideoPayload>('video-creator', q);
      if (res && res.scenes?.length) {
        setVideo(res);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Storyboard failed');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !initialPayload && !autoRanRef.current) {
      autoRanRef.current = true;
      handleGenerate(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();

    const drawFrame = (now: number) => {
      const elapsed = playing ? (now - start) / 1000 : 0.8;
      const totalDur = video.scenes.reduce((a, s) => a + (s.durationSec || 2.5), 0);
      const tLoop = elapsed % Math.max(totalDur, 1);

      let acc = 0;
      let activeScene = video.scenes[0];
      let localT = 0;
      for (const s of video.scenes) {
        const d = s.durationSec || 2.5;
        if (tLoop >= acc && tLoop < acc + d) {
          activeScene = s;
          localT = tLoop - acc;
          break;
        }
        acc += d;
      }

      const w = canvas.width;
      const h = canvas.height;
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, activeScene.bgTop || '#0f172a');
      grad.addColorStop(1, activeScene.bgBottom || '#1e3a8a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = activeScene.accent || '#38bdf8';
      ctx.fillStyle = activeScene.accent || '#38bdf8';

      // Motion graphics
      if (activeScene.motion === 'orbit') {
        for (let i = 0; i < 6; i++) {
          const a = localT * 1.8 + (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.arc(w / 2 + Math.cos(a) * 120, h / 2 + Math.sin(a) * 55, 8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (activeScene.motion === 'bars') {
        for (let i = 0; i < 16; i++) {
          const bh = 30 + Math.abs(Math.sin(localT * 4 + i * 0.5)) * 110;
          ctx.fillRect(110 + i * 36, h - 70 - bh, 22, bh);
        }
      } else if (activeScene.motion === 'wave') {
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 10) {
          const y = h / 2 + Math.sin(x * 0.02 + localT * 4) * 44;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        const rad = 45 + Math.abs(Math.sin(localT * 3)) * 55;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.fillText(activeScene.headline, w / 2, h / 2 - 12);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(activeScene.caption, w / 2, h / 2 + 28);

      if (playing) {
        raf = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [video, playing]);

  const recordWebm = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setError('MediaRecorder not supported in this browser.');
      return;
    }
    setPlaying(true);
    setRecording(true);
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      setVideoUrl(url);
      setRecording(false);
    };
    recorder.start();
    const totalMs = Math.min(video.scenes.reduce((a, s) => a + (s.durationSec || 2.5), 0) * 1000, 12000);
    setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, totalMs);
  };

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleGenerate}
      loading={loading}
      error={error}
      onBack={onBack}
      notice="Local Motion Renderer: Generates AI multi-scene storyboards and renders real .webm motion videos in-browser. Cloud Veo diffusion requires a billing-enabled key and is disabled here."
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: video.title,
          prompt: prompt || video.title,
          payload: video,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Film className="w-4 h-4 text-blue-600" />
              {video.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">{video.summary}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="neu-pill px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              {playing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Pause' : 'Play Preview'}
            </button>
            <button
              type="button"
              onClick={recordWebm}
              disabled={recording}
              className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {recording ? 'Rendering .webm...' : 'Render .webm Video'}
            </button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={760}
          height={420}
          className="w-full max-w-3xl mx-auto rounded-2xl bg-slate-950 block border border-slate-800"
        />

        {videoUrl && (
          <div className="neu-inset rounded-2xl p-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Motion video ready!
            </span>
            <a
              href={videoUrl}
              download={`${video.title.toLowerCase().replace(/\s+/g, '-')}.webm`}
              className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold"
            >
              Download .webm
            </a>
          </div>
        )}
      </div>
    </StudioShell>
  );
}

interface MusicPayload {
  title: string;
  bpm: number;
  key: string;
  waveform: OscillatorType;
  lyrics: string;
  summary: string;
  melodyMidi: number[];
  bassMidi: number[];
  kickSteps: number[];
  snareSteps: number[];
  hihatSteps: number[];
}

const DEFAULT_MUSIC: MusicPayload = {
  title: 'Kathmandu Skyline Synth',
  bpm: 112,
  key: 'C minor',
  waveform: 'triangle',
  lyrics: 'Himal ko chhaaya ma, ROSHNI ko ujaalo\nBHAPUMA studio bata, naya sangeet thaalau\nRhythm ma chaldai chha, sapana ko bato\nVoice command le gaana, aba banchha chhito!',
  summary: '16-step Web Audio synth sequence with melody, bassline, and drum synthesis.',
  melodyMidi: [60, 0, 63, 67, 65, 0, 63, 60, 67, 0, 70, 72, 70, 67, 63, 60],
  bassMidi: [36, 0, 36, 0, 41, 0, 41, 0, 43, 0, 43, 0, 39, 0, 36, 0],
  kickSteps: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  snareSteps: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
  hihatSteps: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function MusicCreatorStudio({
  meta,
  initialPrompt,
  initialPayload,
  onBack,
  onSaveCreation,
  onThinkingChange,
}: {
  meta: StudioMeta;
  initialPrompt?: string;
  initialPayload?: unknown;
  onBack: () => void;
  onSaveCreation: (item: Omit<SavedCreation, 'id' | 'createdAt'>) => void;
  onThinkingChange: (busy: boolean) => void;
}) {
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [track, setTrack] = useState<MusicPayload>(() =>
    initialPayload ? (initialPayload as MusicPayload) : DEFAULT_MUSIC
  );
  const [playing, setPlaying] = useState(false);
  const [activeStep, setActiveStep] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const autoRanRef = useRef(false);

  const stopPlayback = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    setPlaying(false);
    setActiveStep(-1);
  };

  useEffect(() => () => stopPlayback(), []);

  const triggerStep = (step: number, audioCtx: AudioContext) => {
    const now = audioCtx.currentTime;
    const mel = track.melodyMidi[step];
    if (mel > 0) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = track.waveform || 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(mel), now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    }
    const bass = track.bassMidi[step];
    if (bass > 0) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(bass), now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
    if (track.kickSteps[step]) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  };

  const togglePlay = () => {
    if (playing) {
      stopPlayback();
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctxRef.current) ctxRef.current = new AudioCtx();
    if (ctxRef.current.state === 'suspended') ctxRef.current.resume();

    let step = 0;
    const stepMs = (60 / (track.bpm || 112) / 4) * 1000;
    setPlaying(true);
    setActiveStep(0);
    triggerStep(0, ctxRef.current);

    timerRef.current = window.setInterval(() => {
      step = (step + 1) % 16;
      setActiveStep(step);
      if (ctxRef.current) triggerStep(step, ctxRef.current);
    }, stepMs);
  };

  const exportWav = () => {
    const sampleRate = 22050;
    const stepDur = 60 / (track.bpm || 112) / 4;
    const totalSamples = Math.floor(sampleRate * stepDur * 16);
    const buf = new Float32Array(totalSamples);

    for (let s = 0; s < 16; s++) {
      const offset = Math.floor(s * stepDur * sampleRate);
      const mel = track.melodyMidi[s];
      if (mel > 0) {
        const freq = midiToFreq(mel);
        const len = Math.floor(sampleRate * 0.22);
        for (let i = 0; i < len && offset + i < totalSamples; i++) {
          const env = Math.exp((-i / sampleRate) * 10);
          buf[offset + i] += Math.sin((2 * Math.PI * freq * i) / sampleRate) * 0.25 * env;
        }
      }
    }

    const wavBytes = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(wavBytes);
    const writeStr = (off: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, totalSamples * 2, true);
    for (let i = 0; i < totalSamples; i++) {
      const clamped = Math.max(-1, Math.min(1, buf[i]));
      view.setInt16(44 + i * 2, clamped * 32767, true);
    }

    const blob = new Blob([wavBytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${track.title.toLowerCase().replace(/\s+/g, '-')}.wav`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    stopPlayback();
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const res = await callStudioApi<MusicPayload>('music-creator', q);
      if (res && Array.isArray(res.melodyMidi)) {
        setTrack(res);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Music composition failed');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !initialPayload && !autoRanRef.current) {
      autoRanRef.current = true;
      handleGenerate(initialPrompt);
    }
  }, [initialPrompt]);

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleGenerate}
      loading={loading}
      error={error}
      onBack={onBack}
      notice="Web Audio Synth: Composes 16-step melody, bass, drums, and lyrics via ROSHNI AI, plays via Web Audio API, and exports .wav. Cloud Lyria diffusion requires a billing-enabled key."
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: track.title,
          prompt: prompt || track.title,
          payload: track,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Music className="w-4 h-4 text-blue-600" />
              {track.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {track.bpm} BPM · {track.key} · {track.waveform}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {playing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Stop Synth' : 'Play Synth'}
            </button>
            <button
              type="button"
              onClick={exportWav}
              className="neu-pill px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export .wav
            </button>
          </div>
        </div>

        {/* 16-step grid */}
        <div className="grid grid-cols-8 sm:grid-cols-16 gap-1.5">
          {track.melodyMidi.slice(0, 16).map((note, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                const next = [...track.melodyMidi];
                next[idx] = next[idx] > 0 ? 0 : 60 + (idx % 5) * 2;
                setTrack({ ...track, melodyMidi: next });
              }}
              className={`h-14 rounded-xl text-[11px] font-mono font-semibold flex flex-col items-center justify-center cursor-pointer transition-transform ${
                activeStep === idx
                  ? 'ring-2 ring-amber-400 scale-105'
                  : ''
              } ${
                note > 0
                  ? 'neu-btn-blue'
                  : 'neu-inset text-slate-500 dark:text-slate-400'
              }`}
            >
              <span>{idx + 1}</span>
              <span>{note > 0 ? note : '·'}</span>
            </button>
          ))}
        </div>

        <div className="neu-inset rounded-2xl p-4 text-xs leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
          {track.lyrics}
        </div>
      </div>
    </StudioShell>
  );
}
