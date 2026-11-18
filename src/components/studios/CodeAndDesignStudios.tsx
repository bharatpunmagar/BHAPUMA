import { useEffect, useRef, useState } from 'react';
import { Code2, Download, Palette, Play } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { StudioShell } from '../StudioShell';

interface CodePayload {
  title: string;
  language: string;
  explanation: string;
  code: string;
}

const DEFAULT_CODE: CodePayload = {
  title: 'BHAPUMA QuickSort & Stats',
  language: 'javascript',
  explanation: 'Clean recursive QuickSort in JavaScript ready to run inside ROSHNI live JS sandbox.',
  code: `function quickSort(arr) {
  if (arr.length <= 1) return arr;
  const pivot = arr[arr.length - 1];
  const left = arr.slice(0, -1).filter((x) => x <= pivot);
  const right = arr.slice(0, -1).filter((x) => x > pivot);
  return [...quickSort(left), pivot, ...quickSort(right)];
}

const sample = [42, 7, 19, 3, 88, 25];
console.log("Input:", sample);
console.log("Sorted:", quickSort(sample));`,
};

export function CodeGeneratorStudio({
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
  const [data, setData] = useState<CodePayload>(() =>
    initialPayload ? (initialPayload as CodePayload) : DEFAULT_CODE
  );
  const [sandboxOut, setSandboxOut] = useState<string>('');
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
      const res = await callStudioApi<CodePayload>('code-generator', q, { currentCode: data.code });
      if (res && res.code) {
        setData(res);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Code generation failed');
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

  const runSandbox = () => {
    if (!/javascript|js/i.test(data.language)) {
      setSandboxOut(`Live browser execution supports JavaScript. Current language: ${data.language}`);
      return;
    }
    const logs: string[] = [];
    const customConsole = {
      log: (...args: unknown[]) =>
        logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ')),
    };
    try {
      const fn = new Function('console', data.code);
      fn(customConsole);
      setSandboxOut(logs.join('\n') || 'Executed cleanly with no console output.');
    } catch (err) {
      setSandboxOut(`Runtime Error: ${err instanceof Error ? err.message : String(err)}`);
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
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: data.title,
          prompt: prompt || data.title,
          payload: data,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Code2 className="w-4 h-4 text-blue-600" />
              {data.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {data.language} · {data.explanation}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={runSandbox}
              className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Run JS Sandbox
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(`${data.title.toLowerCase().replace(/\s+/g, '-')}.txt`, data.code)}
              className="neu-pill px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Code
            </button>
          </div>
        </div>

        <textarea
          value={data.code}
          onChange={(e) => setData({ ...data, code: e.target.value })}
          aria-label="Generated source code"
          className="neu-inset w-full h-[300px] rounded-2xl p-4 font-mono text-xs text-slate-900 dark:text-slate-100"
        />

        {sandboxOut && (
          <pre className="rounded-2xl bg-slate-950 text-emerald-300 p-4 text-xs font-mono overflow-x-auto">
            {sandboxOut}
          </pre>
        )}
      </div>
    </StudioShell>
  );
}

interface DesignPayload {
  title: string;
  style: string;
  palette: string[];
  summary: string;
  svg: string;
}

const DEFAULT_DESIGN: DesignPayload = {
  title: 'BHAPUMA Emblem & UI Card',
  style: 'Futuristic Geometric Brand Mark',
  palette: ['#1d4ed8', '#38bdf8', '#0f172a', '#f8fafc'],
  summary: 'Scalable SVG brand identity and UI graphic authored by ROSHNI Design Studio.',
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e3a8a"/></linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#60a5fa"/></linearGradient>
  </defs>
  <rect width="800" height="600" rx="32" fill="url(#bg)"/>
  <circle cx="400" cy="260" r="130" fill="none" stroke="url(#ring)" stroke-width="14"/>
  <polygon points="400,155 485,310 315,310" fill="none" stroke="#fbbf24" stroke-width="8"/>
  <circle cx="400" cy="255" r="24" fill="#38bdf8"/>
  <text x="400" y="455" text-anchor="middle" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="38" font-weight="800" letter-spacing="6">BHAPUMA</text>
  <text x="400" y="495" text-anchor="middle" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="16" letter-spacing="3">ROSHNI AI · BHARAT PUN MAGAR</text>
</svg>`,
};

export function DesignStudio({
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
  const [design, setDesign] = useState<DesignPayload>(() =>
    initialPayload ? (initialPayload as DesignPayload) : DEFAULT_DESIGN
  );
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
      const res = await callStudioApi<DesignPayload>('design-studio', q);
      if (res && res.svg) setDesign(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Design creation failed');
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
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: design.title,
          prompt: prompt || design.title,
          payload: design,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-blue-600" />
              {design.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">{design.summary}</p>
          </div>
          <button
            type="button"
            onClick={() => downloadTextFile(`${design.title.toLowerCase().replace(/\s+/g, '-')}.svg`, design.svg, 'image/svg+xml')}
            className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export .svg
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {design.palette.map((hex) => (
            <div key={hex} className="neu-inset px-3 py-1.5 rounded-xl text-xs font-mono flex items-center gap-2">
              <span className="w-4 h-4 rounded-md border border-white/20" style={{ backgroundColor: hex }} />
              <span>{hex}</span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl overflow-hidden bg-slate-900 flex justify-center">
          <div className="w-full max-w-2xl" dangerouslySetInnerHTML={{ __html: design.svg }} />
        </div>
      </div>
    </StudioShell>
  );
}
