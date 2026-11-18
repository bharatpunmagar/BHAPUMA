import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Download, FileSpreadsheet, FileText, FolderOpen, Mail, Plus, Presentation } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { evaluateSheetFormula } from '../../utils/studioLogic';
import { StudioShell } from '../StudioShell';

type WorkspaceTab = 'docs' | 'sheets' | 'slides' | 'gmail' | 'calendar' | 'drive';

interface SlideItem {
  title: string;
  bullets: string[];
}

interface WorkspacePayload {
  tool?: WorkspaceTab;
  title?: string;
  docMarkdown?: string;
  emailSubject?: string;
  emailBody?: string;
  slides?: SlideItem[];
  eventTitle?: string;
  eventDate?: string;
  sheetRows?: string[][];
  summary?: string;
}

const COLS = ['A', 'B', 'C', 'D'] as const;
const INITIAL_GRID: Record<string, string> = {
  A1: 'Item',
  B1: 'Qty',
  C1: 'Price',
  D1: 'Total',
  A2: 'ROSHNI Hub',
  B2: '2',
  C2: '1500',
  D2: '=B2*C2',
  A3: 'Smart Lock',
  B3: '3',
  C3: '4200',
  D3: '=B3*C3',
  A4: 'Grand Total',
  B4: '',
  C4: '',
  D4: '=SUM(D2:D3)',
};

export function WorkspaceToolsStudio({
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
  const [tab, setTab] = useState<WorkspaceTab>('docs');
  const [docTitle, setDocTitle] = useState('BHAPUMA Project Brief');
  const [docMarkdown, setDocMarkdown] = useState(
    '# ROSHNI Workspace Brief\n\n- **Creator:** BHARAT PUN MAGAR\n- **Brand:** BHAPUMA\n- **Contact:** 9704227689\n\nUse natural language above to draft Docs, Sheets, Slides, Emails, or Calendar events.'
  );
  const [grid, setGrid] = useState<Record<string, string>>(INITIAL_GRID);
  const [selectedCell, setSelectedCell] = useState<string>('A1');
  const [slides, setSlides] = useState<SlideItem[]>([
    {
      title: 'ROSHNI AI Creation Platform',
      bullets: ['Built by BHARAT PUN MAGAR (BHAPUMA)', '18+ Voice-First Creation Studios', 'Live Web, 3D, Game, Audio & Research Engines'],
    },
    {
      title: 'Always-On Voice Session',
      bullets: ['Understands Nepali, Hindi, Hinglish & English', 'Full-spectrum animated 4-edge screen lighting'],
    },
  ]);
  const [activeSlide, setActiveSlide] = useState(0);
  const [emailTo, setEmailTo] = useState('team@bhapuma.local');
  const [emailSubject, setEmailSubject] = useState('BHAPUMA Project Update');
  const [emailBody, setEmailBody] = useState(
    'Namaste,\n\nSharing the latest milestone update generated with ROSHNI Workspace Tools.\n\nRegards,\nBHARAT PUN MAGAR\n9704227689'
  );
  const [eventTitle, setEventTitle] = useState('BHAPUMA Release Review');
  const [eventDate, setEventDate] = useState('2026-11-15T10:00');
  const [eventLocation, setEventLocation] = useState('Kathmandu · Studio HQ');
  const [driveItems, setDriveItems] = useState<Array<{ id: string; title: string; kind: string; updatedAt: string }>>([
    { id: 'drv-1', title: 'BHAPUMA Project Brief.md', kind: 'Doc', updatedAt: 'Today' },
    { id: 'drv-2', title: 'Studio Equipment Budget.csv', kind: 'Sheet', updatedAt: 'Today' },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  useEffect(() => {
    if (initialPayload && typeof initialPayload === 'object') {
      const p = initialPayload as WorkspacePayload;
      if (p.tool) setTab(p.tool);
      if (p.title) setDocTitle(p.title);
      if (p.docMarkdown) setDocMarkdown(p.docMarkdown);
      if (p.slides?.length) setSlides(p.slides);
      if (p.emailSubject) setEmailSubject(p.emailSubject);
      if (p.emailBody) setEmailBody(p.emailBody);
      if (p.eventTitle) setEventTitle(p.eventTitle);
      if (p.eventDate) setEventDate(p.eventDate);
    }
  }, [initialPayload]);

  const handleGenerate = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const res = await callStudioApi<WorkspacePayload>('workspace-tools', q, { activeTab: tab });
      if (res.tool && ['docs', 'sheets', 'slides', 'gmail', 'calendar'].includes(res.tool)) {
        setTab(res.tool);
      }
      if (res.title) setDocTitle(res.title);
      if (res.docMarkdown) setDocMarkdown(res.docMarkdown);
      if (res.slides && res.slides.length > 0) {
        setSlides(res.slides);
        setActiveSlide(0);
      }
      if (res.emailSubject) setEmailSubject(res.emailSubject);
      if (res.emailBody) setEmailBody(res.emailBody);
      if (res.eventTitle) setEventTitle(res.eventTitle);
      if (res.eventDate) setEventDate(res.eventDate);
      if (Array.isArray(res.sheetRows) && res.sheetRows.length > 0) {
        const nextGrid: Record<string, string> = {};
        res.sheetRows.forEach((row, rIdx) => {
          row.forEach((val, cIdx) => {
            if (cIdx < COLS.length && rIdx < 8) {
              nextGrid[`${COLS[cIdx]}${rIdx + 1}`] = String(val);
            }
          });
        });
        setGrid(nextGrid);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Workspace generation failed');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !initialPayload && !autoRanRef.current) {
      autoRanRef.current = true;
      if (/sheet|budget|csv|spreadsheet/i.test(initialPrompt)) setTab('sheets');
      else if (/slide|presentation|deck/i.test(initialPrompt)) setTab('slides');
      else if (/gmail|email|mail/i.test(initialPrompt)) setTab('gmail');
      else if (/calendar|meeting|event/i.test(initialPrompt)) setTab('calendar');
      handleGenerate(initialPrompt);
    }
  }, [initialPrompt]);

  const csvOutput = useMemo(() => {
    const rows: string[] = [];
    for (let r = 1; r <= 6; r++) {
      const line = COLS.map((c) => {
        const raw = grid[`${c}${r}`] ?? '';
        const val = raw.startsWith('=') ? evaluateSheetFormula(raw, grid) : raw;
        return `"${val.replace(/"/g, '""')}"`;
      }).join(',');
      rows.push(line);
    }
    return rows.join('\n');
  }, [grid]);

  const exportIcs = () => {
    const dt = eventDate.replace(/[-:]/g, '') + '00';
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//BHAPUMA//ROSHNI//EN',
      'BEGIN:VEVENT',
      `SUMMARY:${eventTitle}`,
      `DTSTART:${dt}`,
      `LOCATION:${eventLocation}`,
      'DESCRIPTION:Scheduled via ROSHNI Workspace Tools',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    downloadTextFile(`${eventTitle.toLowerCase().replace(/\s+/g, '-')}.ics`, ics, 'text/calendar');
  };

  const exportEml = () => {
    const eml = `To: ${emailTo}\r\nSubject: ${emailSubject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${emailBody}`;
    downloadTextFile('roshni-draft.eml', eml, 'message/rfc822');
  };

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: typeof FileText }> = [
    { id: 'docs', label: 'Docs', icon: FileText },
    { id: 'sheets', label: 'Sheets', icon: FileSpreadsheet },
    { id: 'slides', label: 'Slides', icon: Presentation },
    { id: 'gmail', label: 'Gmail', icon: Mail },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'drive', label: 'Drive Vault', icon: FolderOpen },
  ];

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleGenerate}
      loading={loading}
      error={error}
      onBack={onBack}
      notice="Preview Mode (Local Workspace Vault): Works offline & exports real .md, .csv, .eml, and .ics files. Live Google Account OAuth cloud sync is not enabled."
      onSave={() => {
        setDriveItems((prev) => [
          { id: `drv-${Date.now()}`, title: `${docTitle} (${tab})`, kind: tab.toUpperCase(), updatedAt: 'Just now' },
          ...prev,
        ]);
        onSaveCreation({
          studioId: meta.id,
          title: docTitle,
          prompt: prompt || docTitle,
          payload: { tool: tab, title: docTitle, docMarkdown, slides, emailSubject, emailBody, eventTitle, eventDate },
        });
      }}
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  tab === t.id ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'docs' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                aria-label="Document title"
                className="neu-inset rounded-xl px-3 py-2 text-sm font-bold text-slate-900 dark:text-white flex-1 min-w-[200px]"
              />
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(`${docTitle.toLowerCase().replace(/\s+/g, '-')}.md`, docMarkdown, 'text/markdown')
                }
                className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export .md
              </button>
            </div>
            <textarea
              value={docMarkdown}
              onChange={(e) => setDocMarkdown(e.target.value)}
              aria-label="Markdown document editor"
              className="neu-inset w-full h-72 rounded-2xl p-4 font-mono text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        )}

        {tab === 'sheets' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                <span className="neu-pill px-3 py-2 rounded-xl text-xs font-mono font-bold text-blue-700 dark:text-blue-300">
                  {selectedCell}
                </span>
                <input
                  type="text"
                  value={grid[selectedCell] ?? ''}
                  onChange={(e) => setGrid((g) => ({ ...g, [selectedCell]: e.target.value }))}
                  placeholder="Value or formula e.g. =SUM(D2:D3)"
                  aria-label="Formula bar"
                  className="neu-inset flex-1 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={() => downloadTextFile('roshni-sheet.csv', csvOutput, 'text/csv')}
                className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export .csv
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-slate-500 w-10">#</th>
                    {COLS.map((c) => (
                      <th key={c} className="p-2 text-left text-slate-600 dark:text-slate-300 font-mono">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5, 6].map((r) => (
                    <tr key={r} className="border-t border-slate-300/40 dark:border-slate-700/50">
                      <td className="p-2 font-mono text-slate-500">{r}</td>
                      {COLS.map((c) => {
                        const cellId = `${c}${r}`;
                        const raw = grid[cellId] ?? '';
                        const evaluated = raw.startsWith('=') ? evaluateSheetFormula(raw, grid) : raw;
                        const active = selectedCell === cellId;
                        return (
                          <td key={cellId} className="p-1">
                            <input
                              type="text"
                              value={active ? raw : evaluated}
                              onFocus={() => setSelectedCell(cellId)}
                              onChange={(e) => setGrid((g) => ({ ...g, [cellId]: e.target.value }))}
                              aria-label={`Cell ${cellId}`}
                              className={`w-full rounded-lg px-2.5 py-1.5 text-xs tabular-nums ${
                                active
                                  ? 'ring-2 ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                                  : 'neu-inset text-slate-800 dark:text-slate-100'
                              }`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'slides' && (
          <div className="space-y-4">
            <div className="neu-inset rounded-3xl p-6 min-h-[240px] flex flex-col justify-between bg-gradient-to-br from-slate-900 to-blue-950 text-white">
              <div className="text-xs font-mono text-sky-300">
                SLIDE {activeSlide + 1} / {slides.length} · BHAPUMA DECK
              </div>
              <div className="space-y-3 my-4">
                <h3 className="text-xl sm:text-2xl font-bold">{slides[activeSlide]?.title}</h3>
                <ul className="space-y-1.5 text-sm text-slate-200 list-disc pl-5">
                  {slides[activeSlide]?.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex gap-2">
                  {slides.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        activeSlide === idx ? 'bg-sky-500 text-slate-950' : 'bg-white/10 text-white'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSlides((prev) => [
                      ...prev,
                      { title: `New Slide ${prev.length + 1}`, bullets: ['Key point 1', 'Key point 2'] },
                    ])
                  }
                  className="bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Slide
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'gmail' && (
          <div className="space-y-3">
            <input
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="Recipient email"
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              placeholder="Email subject"
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100"
            />
            <textarea
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              className="neu-inset w-full h-44 rounded-2xl p-4 text-sm text-slate-900 dark:text-slate-100"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportEml}
                className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download .eml Draft
              </button>
              <a
                href={`mailto:${encodeURIComponent(emailTo)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`}
                className="neu-pill px-4 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                Open in Mail App
              </a>
            </div>
          </div>
        )}

        {tab === 'calendar' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Event title"
                className="neu-inset rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
              <input
                type="datetime-local"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="neu-inset rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <input
              type="text"
              value={eventLocation}
              onChange={(e) => setEventLocation(e.target.value)}
              placeholder="Location"
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={exportIcs}
              className="neu-btn-blue px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Calendar .ics
            </button>
          </div>
        )}

        {tab === 'drive' && (
          <div className="space-y-2">
            {driveItems.map((item) => (
              <div
                key={item.id}
                className="neu-inset rounded-2xl px-4 py-3 flex items-center justify-between text-xs"
              >
                <div className="font-semibold text-slate-900 dark:text-white">{item.title}</div>
                <div className="text-slate-500">
                  {item.kind} · {item.updatedAt}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </StudioShell>
  );
}
