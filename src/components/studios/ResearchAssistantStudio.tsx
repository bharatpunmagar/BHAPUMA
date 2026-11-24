import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Globe, Search } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { buildAuthHeaders } from '../../utils/licenseApi';
import { resolveApiUrl } from '../../utils/serverConnection';
import { StudioShell } from '../StudioShell';

interface ResearchSource {
  title: string;
  uri: string;
}

interface ResearchPayload {
  query: string;
  text: string;
  sources: ResearchSource[];
}

export function ResearchAssistantStudio({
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
  const [urlsText, setUrlsText] = useState('');
  const [result, setResult] = useState<ResearchPayload>(() =>
    initialPayload
      ? (initialPayload as ResearchPayload)
      : {
          query: 'AI Assistant & Creation Platforms',
          text: 'Enter any research topic or question above (or add optional reference URLs below). ROSHNI uses server-side Google Search and URL Context grounding to synthesize verified citations.',
          sources: [],
        }
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const handleResearch = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const urls = urlsText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => /^https?:\/\//i.test(s));

      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(resolveApiUrl('/api/ai/research'), {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ source: 'studio', query: q, urls }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Research request failed');
      setResult({
        query: q,
        text: data.text || 'Research complete.',
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Research request failed');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !initialPayload && !autoRanRef.current) {
      autoRanRef.current = true;
      handleResearch(initialPrompt);
    }
  }, [initialPrompt]);

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleResearch}
      loading={loading}
      error={error}
      onBack={onBack}
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: `Research: ${result.query.slice(0, 42)}`,
          prompt: result.query,
          payload: result,
        })
      }
    >
      <div className="space-y-4">
        <div className="neu-card rounded-3xl p-4 space-y-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-blue-600" />
            Optional Reference URLs (comma or newline separated)
          </label>
          <textarea
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            placeholder="https://example.com/article"
            className="neu-inset w-full h-16 rounded-2xl p-3 text-xs font-mono text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 neu-card rounded-3xl p-4 space-y-2">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Search className="w-4 h-4 text-blue-600" />
              Research Synthesis
            </h2>
            <div className="neu-inset rounded-2xl p-4 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed min-h-[240px]">
              {result.text}
            </div>
          </div>

          <div className="lg:col-span-5 neu-card rounded-3xl p-4 space-y-3">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              Verified Sources ({result.sources.length})
            </h3>
            <div className="space-y-2 max-h-[320px] overflow-y-auto">
              {result.sources.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Run a grounded search above to view live web citations.
                </p>
              ) : (
                result.sources.map((src, idx) => (
                  <a
                    key={`${src.uri}-${idx}`}
                    href={src.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="neu-inset rounded-2xl p-3 flex items-center justify-between gap-2 hover:ring-2 hover:ring-blue-400 transition-all"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {src.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{src.uri}</div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-blue-600 shrink-0" />
                  </a>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </StudioShell>
  );
}
