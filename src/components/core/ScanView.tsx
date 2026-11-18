import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, ScanLine, Upload } from 'lucide-react';
import { buildAuthHeaders } from '../../utils/licenseApi';

export function ScanView({ onThinkingChange }: { onThinkingChange: (busy: boolean) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [question, setQuestion] = useState('Identify what is in this frame and give clear helpful details.');
  const [analysis, setAnalysis] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let activeStream: MediaStream | null = null;
    let cancelled = false;

    const startCam = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API unavailable here — upload or select an image below to scan with ROSHNI Vision.');
        return;
      }
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (!cancelled && videoRef.current) {
          videoRef.current.srcObject = activeStream;
        }
      } catch {
        if (!cancelled) {
          setCameraError('Camera access unavailable or denied — upload any image below to scan with ROSHNI Vision.');
        }
      }
    };

    startCam();
    return () => {
      cancelled = true;
      activeStream?.getTracks().forEach((t) => t.stop());
    };
  }, [facingMode]);

  const analyzeImageBase64 = async (dataUrl: string) => {
    setLoading(true);
    onThinkingChange(true);
    try {
      const [meta, base64] = dataUrl.split(',');
      const mimeMatch = meta.match(/data:([^;]+)/);
      const mimeType = mimeMatch?.[1] || 'image/jpeg';

      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/analyze-file', {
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

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const url = canvas.toDataURL('image/jpeg', 0.88);
    setCapturedDataUrl(url);
    analyzeImageBase64(url);
  };

  const handleImageUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      setCapturedDataUrl(url);
      analyzeImageBase64(url);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div className="neu-card rounded-3xl overflow-hidden bg-slate-950 text-white relative">
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900/90 border-b border-sky-500/20">
          <div className="flex items-center gap-2 text-xs font-mono font-bold tracking-wider text-sky-400">
            <ScanLine className="w-4 h-4" />
            ROSHNI VISION
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Flip
            </button>
          </div>
        </div>

        <div className="relative h-[320px] sm:h-[380px] flex items-center justify-center bg-slate-950">
          {capturedDataUrl ? (
            <img src={capturedDataUrl} alt="Captured scan frame" className="w-full h-full object-contain" />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          )}

          {/* Futuristic HUD Reticle */}
          <div className="pointer-events-none absolute inset-6 border border-sky-400/35 rounded-2xl flex items-center justify-center">
            <div className="w-24 h-24 border-2 border-sky-400/60 rounded-xl" />
          </div>

          {cameraError && !capturedDataUrl && (
            <div className="absolute inset-x-6 bottom-6 bg-slate-900/90 border border-slate-700 rounded-2xl p-3 text-xs text-slate-200 text-center">
              {cameraError}
            </div>
          )}
        </div>

        <div className="p-4 bg-slate-900/95 space-y-3">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            aria-label="Vision scan prompt"
            className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-2.5 text-xs text-white"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            {!cameraError && (
              <button
                type="button"
                onClick={captureFrame}
                disabled={loading}
                className="neu-btn-blue px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                {loading ? 'Analyzing Frame...' : 'Capture & Analyze'}
              </button>
            )}

            <label className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4 text-sky-400" />
              Scan Image File
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageUpload(e.target.files?.[0] ?? null)}
              />
            </label>

            {capturedDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setCapturedDataUrl(null);
                  setAnalysis('');
                }}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 text-xs font-semibold cursor-pointer"
              >
                Live Camera
              </button>
            )}
          </div>
        </div>
      </div>

      {analysis && (
        <div className="neu-card rounded-3xl p-4 space-y-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">ROSHNI Vision Result</h2>
          <div className="neu-inset rounded-2xl p-4 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
            {analysis}
          </div>
        </div>
      )}
    </div>
  );
}
