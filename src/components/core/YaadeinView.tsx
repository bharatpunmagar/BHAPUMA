import { useState } from 'react';
import { Download, Play, Plus, Trash2, Upload } from 'lucide-react';
import { STUDIOS_CATALOG } from '../../data/presets';
import type { MemoryItem, RoshniRule, SavedCreation, StudioId } from '../../types/roshni';
import { downloadTextFile } from '../../utils/api';
import { createBackupBundle, parseBackupBundle } from '../../utils/studioLogic';

export function YaadeinView({
  memories,
  creations,
  rules,
  onAddMemory,
  onDeleteMemory,
  onOpenCreation,
  onDeleteCreation,
  onRunRoutine,
  onRestoreBackup,
}: {
  memories: MemoryItem[];
  creations: SavedCreation[];
  rules: RoshniRule[];
  onAddMemory: (item: Omit<MemoryItem, 'id' | 'createdAt'>) => void;
  onDeleteMemory: (id: string) => void;
  onOpenCreation: (item: SavedCreation) => void;
  onDeleteCreation: (id: string) => void;
  onRunRoutine: (prompt: string) => void;
  onRestoreBackup: (bundle: { rules: RoshniRule[]; memories: MemoryItem[]; creations: SavedCreation[] }) => void;
}) {
  const [tab, setTab] = useState<'creations' | 'memories' | 'routines' | 'backup'>('creations');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('journal');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  const handleExport = () => {
    const bundle = createBackupBundle(rules, memories, creations);
    downloadTextFile(
      `roshni-bhapuma-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json'
    );
    setBackupStatus('Backup JSON downloaded.');
  };

  const handleImport = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseBackupBundle(String(reader.result || ''));
      if (!parsed) {
        setBackupStatus('Invalid backup JSON file.');
        return;
      }
      onRestoreBackup({
        rules: parsed.rules,
        memories: parsed.memories,
        creations: parsed.creations,
      });
      setBackupStatus(
        `Restored ${parsed.creations.length} creations, ${parsed.memories.length} memories, ${parsed.rules.length} rules.`
      );
    };
    reader.readAsText(file);
  };

  const getStudioName = (id: StudioId) =>
    STUDIOS_CATALOG.find((s) => s.id === id)?.title ?? id;

  return (
    <div className="max-w-4xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Yaadein & Vault</h1>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Saved Studio Creations, Personal Memories, Journal, Learned Routines & JSON Backup.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'creations' as const, label: `Saved Creations (${creations.length})` },
          { id: 'memories' as const, label: `Memories & Journal (${memories.filter((m) => m.category !== 'routine').length})` },
          { id: 'routines' as const, label: `Routines (${memories.filter((m) => m.category === 'routine').length})` },
          { id: 'backup' as const, label: 'Backup & Restore' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer ${
              tab === t.id ? 'neu-btn-blue' : 'neu-pill text-slate-700 dark:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'creations' && (
        <div className="space-y-3">
          {creations.length === 0 ? (
            <div className="neu-card rounded-3xl p-6 text-center text-sm text-slate-600 dark:text-slate-300">
              No saved studio creations yet. Create something in any of the 18 studios and tap &ldquo;Save to Yaadein&rdquo;.
            </div>
          ) : (
            creations.map((c) => (
              <div key={c.id} className="neu-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-blue-600 dark:text-sky-400">
                    {getStudioName(c.studioId)}
                  </div>
                  <h2 className="font-bold text-slate-900 dark:text-white truncate">{c.title}</h2>
                  <p className="text-xs text-slate-500 truncate">{c.prompt}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCreation(c)}
                    className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Open in Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCreation(c.id)}
                    aria-label={`Delete ${c.title}`}
                    className="neu-circle-btn w-9 h-9 rounded-full flex items-center justify-center text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {(tab === 'memories' || tab === 'routines') && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim() || !content.trim()) return;
              onAddMemory({
                title: title.trim(),
                content: content.trim(),
                category: tab === 'routines' ? 'routine' : category,
              });
              setTitle('');
              setContent('');
            }}
            className="neu-card rounded-3xl p-4 space-y-3"
          >
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={tab === 'routines' ? 'Routine name...' : 'Memory or Journal title...'}
                className="neu-inset flex-1 min-w-[200px] rounded-2xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
              />
              {tab === 'memories' && (
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
                  aria-label="Entry type"
                  className="neu-inset rounded-2xl px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value="journal">Journal</option>
                  <option value="memory">Memory</option>
                </select>
              )}
            </div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={tab === 'routines' ? 'Command to execute when triggered...' : 'Write your memory or journal note...'}
              className="neu-inset w-full h-20 rounded-2xl p-3 text-sm text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="neu-btn-blue px-4 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {tab === 'routines' ? 'Add Routine' : 'Save Entry'}
            </button>
          </form>

          <div className="space-y-3">
            {memories
              .filter((m) => (tab === 'routines' ? m.category === 'routine' : m.category !== 'routine'))
              .map((m) => (
                <div key={m.id} className="neu-card rounded-3xl p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase text-blue-600 dark:text-sky-400">
                      {m.category}
                    </div>
                    <h3 className="font-bold text-slate-900 dark:text-white">{m.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{m.content}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {m.category === 'routine' && (
                      <button
                        type="button"
                        onClick={() => onRunRoutine(m.content)}
                        className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Chalao
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(m.id)}
                      aria-label={`Delete ${m.title}`}
                      className="neu-circle-btn w-9 h-9 rounded-full flex items-center justify-center text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="neu-card rounded-3xl p-5 space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white">
            BHAPUMA Encrypted-Ready JSON Backup
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Export or restore all saved ROSHNI creations, memories, routines, and rules.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="neu-btn-blue px-5 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export Backup JSON
            </button>
            <label className="neu-pill px-5 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2 text-slate-800 dark:text-slate-100 cursor-pointer">
              <Upload className="w-4 h-4 text-blue-600" />
              Restore from JSON
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => handleImport(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          {backupStatus && (
            <p className="text-xs font-semibold text-blue-700 dark:text-sky-300">{backupStatus}</p>
          )}
        </div>
      )}
    </div>
  );
}
