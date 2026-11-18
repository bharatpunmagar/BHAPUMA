import { useEffect, useRef, useState } from 'react';
import { Code2, Download, Monitor, Smartphone, Tablet } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { StudioShell } from '../StudioShell';

interface WebsitePayload {
  title: string;
  summary: string;
  html: string;
}

const DEFAULT_SITE: WebsitePayload = {
  title: 'BHAPUMA Studio Showcase',
  summary: 'Responsive landing page built by ROSHNI for BHARAT PUN MAGAR (BHAPUMA).',
  html: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
  *{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,sans-serif}
  body{background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#f8fafc;min-height:100vh;padding:36px 24px}
  .wrap{max-width:960px;margin:0 auto}
  header{display:flex;justify-content:space-between;align-items:center;margin-bottom:48px}
  .brand{font-weight:800;font-size:20px;letter-spacing:.04em}
  .btn{background:#38bdf8;color:#0f172a;border:0;padding:10px 20px;border-radius:10px;font-weight:700;cursor:pointer}
  h1{font-size:clamp(28px,5vw,52px);line-height:1.1;margin-bottom:16px}
  p{color:#cbd5e1;font-size:17px;max-width:600px;line-height:1.6;margin-bottom:28px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-top:36px}
  .card{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:20px}
</style></head><body><div class="wrap">
  <header><div class="brand">BHAPUMA</div><button class="btn" onclick="document.getElementById('msg').textContent='ROSHNI Ready — Contact 9704227689'">Connect</button></header>
  <h1>Built with ROSHNI by BHARAT PUN MAGAR</h1>
  <p id="msg">Describe any website, SaaS landing page, or portfolio in voice or text to preview and export live HTML5.</p>
  <div class="grid">
    <div class="card"><h3>Responsive Grid</h3><p style="font-size:14px;margin:8px 0 0">Scales seamlessly across desktop, tablet, and Android mobile screens.</p></div>
    <div class="card"><h3>Zero Dependencies</h3><p style="font-size:14px;margin:8px 0 0">Self-contained HTML, CSS, and interactive JavaScript.</p></div>
    <div class="card"><h3>Instant Export</h3><p style="font-size:14px;margin:8px 0 0">Download production-ready .html files with one tap.</p></div>
  </div>
</div></body></html>`,
};

export function WebsiteBuilderStudio({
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
  const [site, setSite] = useState<WebsitePayload>(() =>
    initialPayload ? (initialPayload as WebsitePayload) : DEFAULT_SITE
  );
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [showCode, setShowCode] = useState(false);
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
      const result = await callStudioApi<WebsitePayload>('website-builder', q);
      if (result && result.html) {
        setSite(result);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Website generation failed');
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

  const widthClass =
    viewport === 'mobile' ? 'w-[375px]' : viewport === 'tablet' ? 'w-[768px]' : 'w-full';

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
          title: site.title,
          prompt: prompt || site.title,
          payload: site,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white">{site.title}</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">{site.summary}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              aria-label="Desktop viewport"
              className={`p-2 rounded-xl cursor-pointer ${
                viewport === 'desktop' ? 'neu-btn-blue' : 'neu-pill text-slate-700 dark:text-slate-200'
              }`}
            >
              <Monitor className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              aria-label="Tablet viewport"
              className={`p-2 rounded-xl cursor-pointer ${
                viewport === 'tablet' ? 'neu-btn-blue' : 'neu-pill text-slate-700 dark:text-slate-200'
              }`}
            >
              <Tablet className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              aria-label="Mobile viewport"
              className={`p-2 rounded-xl cursor-pointer ${
                viewport === 'mobile' ? 'neu-btn-blue' : 'neu-pill text-slate-700 dark:text-slate-200'
              }`}
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              className="neu-pill px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              {showCode ? 'Live Preview' : 'Edit HTML'}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${site.title.toLowerCase().replace(/\s+/g, '-') || 'website'}.html`,
                  site.html,
                  'text/html;charset=utf-8'
                )
              }
              className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export .html
            </button>
          </div>
        </div>

        {showCode ? (
          <textarea
            value={site.html}
            onChange={(e) => setSite({ ...site, html: e.target.value })}
            aria-label="HTML source code"
            className="neu-inset w-full h-[460px] rounded-2xl p-4 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
        ) : (
          <div className="w-full overflow-x-auto flex justify-center bg-slate-200/70 dark:bg-slate-900/80 rounded-2xl p-3">
            <iframe
              title="Live Website Preview"
              data-testid="website-preview-iframe"
              srcDoc={site.html}
              sandbox="allow-scripts"
              className={`${widthClass} max-w-full h-[460px] rounded-xl bg-white shadow-lg border-0 transition-all duration-200`}
            />
          </div>
        )}
      </div>
    </StudioShell>
  );
}
