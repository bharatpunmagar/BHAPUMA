import { useEffect, useRef, useState } from 'react';
import { Box, Download, Eye, RotateCcw } from 'lucide-react';
import { DEFAULT_THREE_SCENE } from '../../data/presets';
import type { SavedCreation, StudioMeta, ThreeSceneSpec } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { StudioShell } from '../StudioShell';
import { ThreeViewport } from '../ThreeViewport';

export function ThreeDStudio({
  meta,
  isXr,
  initialPrompt,
  initialPayload,
  onBack,
  onSaveCreation,
  onThinkingChange,
}: {
  meta: StudioMeta;
  isXr?: boolean;
  initialPrompt?: string;
  initialPayload?: unknown;
  onBack: () => void;
  onSaveCreation: (item: Omit<SavedCreation, 'id' | 'createdAt'>) => void;
  onThinkingChange: (busy: boolean) => void;
}) {
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [spec, setSpec] = useState<ThreeSceneSpec>(() =>
    initialPayload ? (initialPayload as ThreeSceneSpec) : DEFAULT_THREE_SCENE
  );
  const [wireframe, setWireframe] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [xrSupport, setXrSupport] = useState<string>('Checking WebXR...');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  useEffect(() => {
    if (!isXr) return;
    const xr = (navigator as Navigator & { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (!xr?.isSessionSupported) {
      setXrSupport('WebXR API unavailable on this browser — running 3D Spatial Preview');
      return;
    }
    Promise.all([
      xr.isSessionSupported('immersive-vr').catch(() => false),
      xr.isSessionSupported('immersive-ar').catch(() => false),
    ]).then(([vr, ar]) => {
      if (vr || ar) {
        setXrSupport(`Headset ready (${vr ? 'VR' : ''}${vr && ar ? ' + ' : ''}${ar ? 'AR' : ''})`);
      } else {
        setXrSupport('No VR/AR headset detected — running 3D Spatial Preview');
      }
    });
  }, [isXr]);

  const handleGenerate = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const result = await callStudioApi<ThreeSceneSpec>(meta.id, q);
      if (result && Array.isArray(result.parts)) {
        setSpec(result);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '3D scene generation failed');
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
      notice={isXr ? `XR Device Status: ${xrSupport}` : undefined}
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: spec.title,
          prompt: prompt || spec.title,
          payload: spec,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Box className="w-4 h-4 text-blue-600" />
              {spec.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {spec.description} · {spec.parts.length} PBR meshes · Drag to orbit, scroll to zoom
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setWireframe((w) => !w)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                wireframe ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Wireframe
            </button>
            <button
              type="button"
              onClick={() => setResetSignal((s) => s + 1)}
              className="neu-pill px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset View
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${spec.title.toLowerCase().replace(/\s+/g, '-')}-scene.json`,
                  JSON.stringify(spec, null, 2),
                  'application/json'
                )
              }
              className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Scene JSON
            </button>
          </div>
        </div>

        <ThreeViewport spec={spec} wireframe={wireframe} resetSignal={resetSignal} />

        <div className="flex flex-wrap gap-2">
          {spec.parts.map((part) => (
            <div
              key={part.id}
              className="neu-inset px-3 py-1.5 rounded-xl text-xs text-slate-700 dark:text-slate-200 flex items-center gap-2"
            >
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: part.color }}
              />
              <span>{part.name}</span>
              <span className="text-slate-500">({part.shape})</span>
            </div>
          ))}
        </div>
      </div>
    </StudioShell>
  );
}
