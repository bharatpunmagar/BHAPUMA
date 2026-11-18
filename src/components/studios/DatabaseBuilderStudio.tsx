import { useEffect, useRef, useState } from 'react';
import { Database, Download, Plus } from 'lucide-react';
import type { DbTable, SavedCreation, StudioMeta } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { generateDDLFromTables } from '../../utils/studioLogic';
import { StudioShell } from '../StudioShell';

interface DatabasePayload {
  title: string;
  summary: string;
  tables: DbTable[];
}

const DEFAULT_DB: DatabasePayload = {
  title: 'BHAPUMA Store Schema',
  summary: 'Normalized SQL schema with customers and orders tables.',
  tables: [
    {
      name: 'customers',
      columns: [
        { name: 'id', type: 'SERIAL', primaryKey: true, nullable: false },
        { name: 'full_name', type: 'TEXT', nullable: false },
        { name: 'phone', type: 'TEXT', nullable: false },
      ],
      rows: [
        { id: 1, full_name: 'BHARAT PUN MAGAR', phone: '9704227689' },
        { id: 2, full_name: 'Aarav Thapa', phone: '9800000001' },
      ],
    },
    {
      name: 'orders',
      columns: [
        { name: 'id', type: 'SERIAL', primaryKey: true, nullable: false },
        { name: 'customer_id', type: 'INTEGER', nullable: false },
        { name: 'total_npr', type: 'NUMERIC', nullable: false },
      ],
      rows: [{ id: 101, customer_id: 1, total_npr: 4500 }],
    },
  ],
};

export function DatabaseBuilderStudio({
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
  const [db, setDb] = useState<DatabasePayload>(() =>
    initialPayload ? (initialPayload as DatabasePayload) : DEFAULT_DB
  );
  const [dialect, setDialect] = useState<'postgresql' | 'sqlite'>('postgresql');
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
      const res = await callStudioApi<DatabasePayload>('database-builder', q);
      if (res && Array.isArray(res.tables)) setDb(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Schema generation failed');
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

  const ddl = generateDDLFromTables(db.tables, dialect);

  const addSampleRow = (tableIndex: number) => {
    const nextTables = [...db.tables];
    const t = nextTables[tableIndex];
    const newRow: Record<string, string | number | boolean> = {};
    t.columns.forEach((c) => {
      if (c.name === 'id') newRow[c.name] = t.rows.length + 1;
      else if (c.type === 'INTEGER' || c.type === 'NUMERIC') newRow[c.name] = 100;
      else if (c.type === 'BOOLEAN') newRow[c.name] = true;
      else newRow[c.name] = 'New Entry';
    });
    nextTables[tableIndex] = { ...t, rows: [...t.rows, newRow] };
    setDb({ ...db, tables: nextTables });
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
          title: db.title,
          prompt: prompt || db.title,
          payload: db,
        })
      }
    >
      <div className="space-y-5">
        <div className="neu-card rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600" />
                {db.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">{db.summary}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDialect('postgresql')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  dialect === 'postgresql' ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
                }`}
              >
                PostgreSQL
              </button>
              <button
                type="button"
                onClick={() => setDialect('sqlite')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  dialect === 'sqlite' ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
                }`}
              >
                SQLite
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(`${db.title.toLowerCase().replace(/\s+/g, '-')}.sql`, ddl, 'application/sql')
                }
                className="neu-btn-blue px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export .sql
              </button>
            </div>
          </div>

          <pre className="neu-inset rounded-2xl p-4 text-xs font-mono overflow-x-auto text-slate-900 dark:text-slate-100">
            {ddl}
          </pre>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {db.tables.map((table, idx) => (
            <div key={table.name} className="neu-card rounded-3xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white font-mono">
                  {table.name}
                </h3>
                <button
                  type="button"
                  onClick={() => addSampleRow(idx)}
                  className="neu-pill px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 text-blue-700 dark:text-blue-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-300/60 dark:border-slate-700">
                      {table.columns.map((c) => (
                        <th key={c.name} className="py-1.5 px-2 font-mono text-slate-700 dark:text-slate-300">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-slate-200/40 dark:border-slate-800">
                        {table.columns.map((c) => (
                          <td key={c.name} className="py-1.5 px-2 tabular-nums text-slate-900 dark:text-slate-100">
                            {String(row[c.name] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </StudioShell>
  );
}
