import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Sparkles, Upload, Video, X } from 'lucide-react';
import { buildAuthHeaders } from '../../utils/licenseApi';
import { resolveApiUrl } from '../../utils/serverConnection';

interface ScanViewProps {
  assistantName?: string;
  onThinkingChange: (busy: boolean) => void;
}

export function ScanView({ assistantName = 'ROSHNI', onThinkingChange }: ScanViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLive, setCameraLive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [question, setQuestion] = useState(
    'Identify what is in this frame and give clear helpful details.'
  );
  const [analysis, setAnalysis] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [frameNumber, setFrameNumber] = useState(4203);

  const displayAiName = assistantName.trim() || 'ROSHNI';

  // Subtle tactical telemetry frame ticker when camera is active
  useEffect(() => {
    if (!cameraLive && !loading) return;
    const id = window.setInterval(() => {
      setFrameNumber((n) => (n + 1) % 999999);
    }, 120);
    return () => window.clearInterval(id);
  }, [cameraLive, loading]);

  // Manage camera stream lifecycle cleanly
  useEffect(() => {
    if (!cameraActive) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraLive(false);
      return;
    }

    let cancelled = false;
    const startCam = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API unavailable here — upload an image using REC / Upload below.');
        setCameraActive(false);
        setToolsOpen(true);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraLive(true);
      } catch {
        if (!cancelled) {
          setCameraError('Camera permission denied or unavailable — upload an image to scan.');
          setCameraActive(false);
          setToolsOpen(true);
        }
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraLive(false);
    };
  }, [cameraActive, facingMode]);

  const analyzeImageBase64 = async (dataUrl: string) => {
    setLoading(true);
    setToolsOpen(true);
    onThinkingChange(true);
    try {
      const [meta, base64] = dataUrl.split(',');
      const mimeMatch = meta.match(/data:([^;]+)/);
      const mimeType = mimeMatch?.[1] || 'image/jpeg';

      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(resolveApiUrl('/api/ai/analyze-file'), {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          source: 'core_scan',
          fileName: 'roshni-vision-frame.jpg',
          mimeType,
          base64Data: base64,
          prompt: question,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Vision scan failed');
      setAnalysis(data.text || 'Scan complete.');
    } catch (e) {
      setAnalysis(e instanceof Error ? e.message : 'Vision scan failed');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  const captureFrameAndAnalyze = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setToolsOpen(true);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const url = canvas.toDataURL('image/jpeg', 0.88);
    setCapturedDataUrl(url);
    void analyzeImageBase64(url);
  };

  const handlePrimaryOrbPress = () => {
    if (capturedDataUrl) {
      void analyzeImageBase64(capturedDataUrl);
      return;
    }
    if (!cameraActive) {
      setCameraActive(true);
      return;
    }
    if (cameraLive) {
      captureFrameAndAnalyze();
    } else {
      setToolsOpen(true);
    }
  };

  const handleImageUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      setCapturedDataUrl(url);
      void analyzeImageBase64(url);
    };
    reader.readAsDataURL(file);
  };

  const statusLine = loading
    ? `> ANALYZING — ${displayAiName} vision frame scan chal raha hai...`
    : cameraLive
      ? `> LIVE FEED — center orb dabao frame analyze karne ke liye`
      : `> STANDBY — session shuru karo, ${displayAiName} ko aankhein do`;

  return (
    <div
      data-testid="scanner-hud-root"
      className="relative w-full h-[calc(100dvh-56px)] min-h-[560px] bg-[#080509] text-white overflow-hidden select-none"
    >
      {/* Subtle obsidian-plum tactical backdrop gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 42%, rgba(72,18,28,0.22) 0%, rgba(10,7,14,0.96) 70%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 42px 42px, 42px 42px',
        }}
      />

      {/* Full Center Crosshair Hairlines */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/[0.06]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/[0.06]" />

      {/* Live Video Feed or Captured Photo */}
      {capturedDataUrl ? (
        <img
          src={capturedDataUrl}
          alt="Captured scanner frame"
          className="absolute inset-0 w-full h-full object-contain bg-black/70"
        />
      ) : cameraActive ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            cameraLive ? 'opacity-90' : 'opacity-0'
          }`}
        />
      ) : null}

      {/* Double-Lined Corner Viewfinder Brackets */}
      <div aria-hidden="true" className="pointer-events-none absolute top-14 bottom-24 inset-x-5 z-10">
        {/* Top-Left Bracket */}
        <div className="absolute top-0 left-0 w-9 h-9 border-t-2 border-l-2 border-[#3b6196]/85">
          <div className="absolute top-1.5 left-1.5 w-6 h-6 border-t border-l border-[#3b6196]/50" />
        </div>
        {/* Top-Right Bracket */}
        <div className="absolute top-0 right-0 w-9 h-9 border-t-2 border-r-2 border-[#3b6196]/85">
          <div className="absolute top-1.5 right-1.5 w-6 h-6 border-t border-r border-[#3b6196]/50" />
        </div>
        {/* Bottom-Left Bracket */}
        <div className="absolute bottom-0 left-0 w-9 h-9 border-b-2 border-l-2 border-[#3b6196]/85">
          <div className="absolute bottom-1.5 left-1.5 w-6 h-6 border-b border-l border-[#3b6196]/50" />
        </div>
        {/* Bottom-Right Bracket */}
        <div className="absolute bottom-0 right-0 w-9 h-9 border-b-2 border-r-2 border-[#3b6196]/85">
          <div className="absolute bottom-1.5 right-1.5 w-6 h-6 border-b border-r border-[#3b6196]/50" />
        </div>
      </div>

      {/* Top Vision Telemetry & Camera Indicator */}
      <div className="absolute top-3 inset-x-5 z-20 font-mono pointer-events-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.22em] text-[#7ca4ff]">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                loading
                  ? 'bg-sky-300 animate-ping'
                  : cameraLive
                    ? 'bg-emerald-400 animate-pulse'
                    : 'bg-[#7ca4ff]'
              }`}
            />
            <span>{displayAiName.toUpperCase()} VISION</span>
          </div>
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            aria-label="Toggle camera facing mode"
            className="pointer-events-auto text-[10px] tracking-[0.18em] text-[#7ca4ff]/75 hover:text-sky-300 cursor-pointer"
          >
            {facingMode === 'environment' ? 'BACK CAM' : 'FRONT CAM'}
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-slate-400/90 leading-snug">{statusLine}</p>
      </div>

      {/* Center Futuristic Circular Reticle */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-14 z-10">
        <svg viewBox="0 0 260 260" className="w-64 h-64 overflow-visible" aria-hidden="true">
          {/* Outer dashed ring */}
          <circle
            cx="130"
            cy="130"
            r="116"
            fill="none"
            stroke="#3b82f6"
            strokeOpacity="0.42"
            strokeWidth="1.5"
            strokeDasharray="10 9"
          />

          {/* 4 segmented inner arcs */}
          <circle
            cx="130"
            cy="130"
            r="84"
            fill="none"
            stroke="#4f8ef7"
            strokeOpacity="0.88"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="78 54"
            transform="rotate(-70 130 130)"
          />

          {/* 4 cardinal inward tick marks */}
          <line x1="130" y1="46" x2="130" y2="57" stroke="#4f8ef7" strokeWidth="2.2" />
          <line x1="214" y1="130" x2="203" y2="130" stroke="#4f8ef7" strokeWidth="2.2" />
          <line x1="130" y1="214" x2="130" y2="203" stroke="#4f8ef7" strokeWidth="2.2" />
          <line x1="46" y1="130" x2="57" y2="130" stroke="#4f8ef7" strokeWidth="2.2" />

          {/* Glowing center blue target dot */}
          <circle cx="130" cy="130" r="10" fill="#3b82f6" fillOpacity="0.18" />
          <circle cx="130" cy="130" r="5" fill="#4f94ff" />
        </svg>
      </div>

      {/* Bottom-Left HUD Frame Telemetry */}
      <div className="pointer-events-none absolute bottom-44 left-5 z-20 font-mono space-y-1">
        <div className="text-[10px] tracking-[0.12em] text-[#4e7cd8]/85">
          FRM {String(frameNumber).padStart(6, '0')} &nbsp; SIG 7B
        </div>
        <div
          className={`text-[10px] tracking-[0.12em] ${
            loading
              ? 'text-sky-300'
              : cameraLive
                ? 'text-emerald-400'
                : 'text-slate-500'
          }`}
        >
          {loading ? 'AI-FEED SCANNING' : cameraLive ? 'AI-FEED LIVE' : 'AI-FEED OFFLINE'}
        </div>
      </div>

      {/* Bottom Primary HUD Control Row (Matches reference: FLIP — Glowing Orb — REC) */}
      <div className="absolute bottom-24 inset-x-0 z-20 flex items-end justify-center gap-8 px-4">
        <button
          type="button"
          onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
          data-testid="scanner-flip-btn"
          aria-label="Flip camera"
          className="flex flex-col items-center gap-1.5 cursor-pointer group"
        >
          <span className="w-12 h-12 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white group-hover:border-sky-400/50 transition-colors">
            <RefreshCw className="w-4 h-4 text-slate-200" />
          </span>
          <span className="font-mono text-[10px] tracking-[0.16em] text-[#5e8ef7]">FLIP</span>
        </button>

        <button
          type="button"
          onClick={handlePrimaryOrbPress}
          disabled={loading}
          data-testid="scanner-orb-btn"
          aria-label={
            cameraLive
              ? 'Capture and scan frame with AI Vision'
              : 'Activate AI Vision camera session'
          }
          className="relative w-16 h-16 rounded-full cursor-pointer transition-transform active:scale-95 disabled:opacity-60 flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, #ffffff 36%, #a8cbff 64%, rgba(45,108,223,0.45) 86%, rgba(45,108,223,0) 100%)',
            boxShadow: cameraLive
              ? '0 0 32px rgba(56,189,248,0.9), 0 0 14px rgba(255,255,255,0.85)'
              : '0 0 26px rgba(96,165,250,0.68)',
          }}
        >
          <span className="sr-only">Scan</span>
        </button>

        <button
          type="button"
          onClick={() => setToolsOpen((o) => !o)}
          data-testid="scanner-rec-btn"
          aria-label="Open scanner upload & analysis tools"
          className="flex flex-col items-center gap-1.5 cursor-pointer group"
        >
          <span className="w-12 h-12 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-slate-300 group-hover:border-sky-400/50 transition-colors">
            <Video className="w-4 h-4" />
          </span>
          <span className="font-mono text-[10px] tracking-[0.16em] text-[#5e8ef7]">REC</span>
        </button>
      </div>

      {/* Hidden File Input for Image Scanning */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleImageUpload(e.target.files?.[0] ?? null)}
      />

      {/* Slide-up Tactical Tools / Prompt / Result Panel (hidden by default so standby matches clean HUD) */}
      {(toolsOpen || analysis || cameraError) && (
        <div
          data-testid="scanner-tools-sheet"
          className="absolute inset-x-3 bottom-24 z-30 rounded-3xl bg-[#0d121f]/95 border border-blue-400/30 backdrop-blur-xl p-4 space-y-3 shadow-2xl max-h-[58dvh] overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[11px] font-bold tracking-wider text-sky-400">
              <Sparkles className="w-3.5 h-3.5" />
              {displayAiName.toUpperCase()} VISION CONSOLE
            </div>
            <button
              type="button"
              onClick={() => {
                setToolsOpen(false);
                setCameraError(null);
              }}
              aria-label="Close vision console"
              className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {cameraError && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-200">
              {cameraError}
            </div>
          )}

          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            aria-label="Vision scan prompt"
            className="w-full rounded-xl bg-slate-900/90 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
          />

          <div className="flex flex-wrap gap-2">
            {cameraLive ? (
              <button
                type="button"
                onClick={captureFrameAndAnalyze}
                disabled={loading}
                className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {loading ? 'Analyzing...' : 'Capture & Analyze'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCameraActive(true)}
                className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Start Live Camera
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              Upload Photo
            </button>

            {(capturedDataUrl || cameraActive) && (
              <button
                type="button"
                onClick={() => {
                  setCapturedDataUrl(null);
                  setAnalysis('');
                  setCameraActive(false);
                }}
                className="px-3 py-2 rounded-xl bg-white/10 text-xs font-semibold cursor-pointer"
              >
                Reset Standby
              </button>
            )}
          </div>

          {analysis && (
            <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3 text-xs text-slate-100 whitespace-pre-wrap leading-relaxed">
              {analysis}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
