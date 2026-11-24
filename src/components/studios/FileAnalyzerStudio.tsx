import { useState } from 'react';
import { FileCode2, FileText, Image as ImageIcon, Music, Upload } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { buildAuthHeaders } from '../../utils/licenseApi';
import { resolveApiUrl } from '../../utils/serverConnection';
import { StudioShell } from '../StudioShell';

interface LoadedFile {
  name: string;
  mimeType: string;
  size: number;
  base64Data?: string;
  textContent?: string;
  previewUrl?: string;
}

export function FileAnalyzerStudio({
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
  const [prompt, setPrompt] = useState(
    initialPrompt || 'Analyze this file in detail, summarize key insights, and list next actions.'
  );
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [analysis, setAnalysis] = useState<string>(() => {
    if (initialPayload && typeof (initialPayload as { analysis?: string }).analysis === 'string') {
      return (initialPayload as { analysis: string }).analysis;
    }
    return '';
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFilePick = (picked: File | null) => {
    if (!picked) return;
    setError(null);
    const mime = picked.type || 'text/plain';
    const isBinary =
      mime.startsWith('image/') || mime === 'application/pdf' || mime.startsWith('audio/');

    if (isBinary) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64Data = result.includes(',') ? result.split(',')[1] : result;
        setFile({
          name: picked.name,
          mimeType: mime,
          size: picked.size,
          base64Data,
          previewUrl: mime.startsWith('image/') || mime.startsWith('audio/') ? result : undefined,
        });
      };
      reader.readAsDataURL(picked);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        setFile({
          name: picked.name,
          mimeType: mime,
          size: picked.size,
          textContent: String(reader.result || ''),
        });
      };
      reader.readAsText(picked);
    }
  };

  const handleAnalyze = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!file && !q) {
      setError('Please upload a file (image, PDF, audio, CSV, JSON, Markdown, or source code) first.');
      return;
    }
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(resolveApiUrl('/api/ai/analyze-file'), {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          source: 'studio',
          fileName: file?.name,
          mimeType: file?.mimeType,
          base64Data: file?.base64Data,
          textContent: file?.textContent,
          prompt: q,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'File analysis failed');
      setAnalysis(data.text || 'Analysis complete.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'File analysis failed');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleAnalyze}
      loading={loading}
      error={error}
      onBack={onBack}
      onSave={
        analysis
          ? () =>
              onSaveCreation({
                studioId: meta.id,
                title: file ? `Analysis: ${file.name}` : 'File Analysis',
                prompt,
                payload: { fileName: file?.name, analysis },
              })
          : undefined
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 neu-card rounded-3xl p-4 space-y-4">
          <label className="neu-inset rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-2 cursor-pointer border border-dashed border-blue-400/50 hover:border-blue-500 transition-colors">
            <Upload className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Upload Image, PDF, Audio, CSV, JSON, or Code
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Supports .png, .jpg, .webp, .pdf, .mp3, .wav, .csv, .json, .md, .ts, .py
            </div>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf,.mp3,.wav,.csv,.json,.md,.txt,.ts,.tsx,.js,.py"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
            />
          </label>

          {file && (
            <div className="space-y-3">
              <div className="neu-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {file.mimeType.startsWith('image/') ? (
                    <ImageIcon className="w-4 h-4 text-blue-600 shrink-0" />
                  ) : file.mimeType.startsWith('audio/') ? (
                    <Music className="w-4 h-4 text-blue-600 shrink-0" />
                  ) : file.mimeType === 'application/pdf' ? (
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  ) : (
                    <FileCode2 className="w-4 h-4 text-blue-600 shrink-0" />
                  )}
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    {file.name}
                  </span>
                </div>
                <span className="text-slate-500 shrink-0 tabular-nums">
                  {Math.max(1, Math.round(file.size / 1024))} KB
                </span>
              </div>

              {file.previewUrl && file.mimeType.startsWith('image/') && (
                <img
                  src={file.previewUrl}
                  alt={file.name}
                  className="w-full max-h-64 object-contain rounded-2xl bg-slate-900/5"
                />
              )}
              {file.previewUrl && file.mimeType.startsWith('audio/') && (
                <audio controls src={file.previewUrl} className="w-full" />
              )}
              {file.textContent !== undefined && (
                <pre className="neu-inset rounded-2xl p-3 text-xs font-mono text-slate-800 dark:text-slate-100 max-h-56 overflow-auto whitespace-pre-wrap">
                  {file.textContent.slice(0, 3500)}
                </pre>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 neu-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">
              ROSHNI Multimodal Analysis
            </h2>
            {file && (
              <button
                type="button"
                onClick={() => handleAnalyze()}
                disabled={loading}
                className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {loading ? 'Analyzing...' : 'Analyze Uploaded File'}
              </button>
            )}
          </div>

          <div className="neu-inset rounded-2xl p-4 min-h-[260px] text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
            {analysis ||
              'Upload any supported file on the left and tap "Analyze Uploaded File" or submit a prompt above.'}
          </div>
        </div>
      </div>
    </StudioShell>
  );
}
