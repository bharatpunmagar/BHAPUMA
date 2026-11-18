import type { ReactNode } from 'react';
import { ArrowLeft, Mic, Sparkles } from 'lucide-react';
import type { StudioMeta } from '../types/roshni';

interface StudioShellProps {
  meta: StudioMeta;
  prompt: string;
  onPromptChange: (val: string) => void;
  onGenerate: (customPrompt?: string) => void;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onSave?: () => void;
  saveLabel?: string;
  generateLabel?: string;
  notice?: string;
  children: ReactNode;
}

export function StudioShell({
  meta,
  prompt,
  onPromptChange,
  onGenerate,
  loading,
  error,
  onBack,
  onSave,
  saveLabel = 'Save to Yaadein',
  generateLabel = 'Create with ROSHNI',
  notice,
  children,
}: StudioShellProps) {
  return (
    <div className="w-full px-3 pt-1.5 pb-8 space-y-3.5">
      {/* Compact Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Studio Hub"
            className="neu-circle-btn w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>{String(meta.number).padStart(2, '0')}</span>
              <span aria-hidden="true">·</span>
              <span>{meta.category}</span>
              <span aria-hidden="true">·</span>
              <span>{meta.modeTag}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {meta.title}
            </h1>
          </div>
        </div>

        {onSave && (
          <button
            type="button"
            onClick={onSave}
            className="neu-pill px-4 py-2.5 rounded-full text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {saveLabel}
          </button>
        )}
      </div>

      {notice && (
        <div className="neu-card rounded-2xl px-4 py-3 text-xs text-slate-700 dark:text-slate-200">
          {notice}
        </div>
      )}

      {/* Natural Language Prompt Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGenerate();
        }}
        className="neu-card rounded-3xl p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder={`Describe what to create — e.g. "${meta.voiceExample}"`}
            aria-label={`${meta.title} prompt`}
            className="neu-inset flex-1 rounded-2xl px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-2 focus:outline-blue-500"
          />
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="neu-btn-blue px-6 py-3 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Creating...' : generateLabel}
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Mic className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>Voice command: &ldquo;{meta.voiceExample}&rdquo;</span>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Studio Workspace Content */}
      <div>{children}</div>
    </div>
  );
}
