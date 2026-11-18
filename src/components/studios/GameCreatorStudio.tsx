import { useEffect, useRef, useState } from 'react';
import { Code2, Download, Gamepad2 } from 'lucide-react';
import { DEFAULT_PLAYABLE_GAME_HTML } from '../../data/presets';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { callStudioApi, downloadTextFile } from '../../utils/api';
import { StudioShell } from '../StudioShell';

interface GamePayload {
  title: string;
  genre: string;
  controlsHint: string;
  summary: string;
  html: string;
}

const DEFAULT_GAME: GamePayload = {
  title: 'ROSHNI Star Defender',
  genre: '2D Arcade Space Shooter',
  controlsHint: 'Arrow Keys / A-D to move · Space to fire · Touch controls enabled',
  summary: 'Fast-paced 2D Canvas arcade shooter with live Score/Shield HUD and mobile touch controls.',
  html: DEFAULT_PLAYABLE_GAME_HTML,
};

export function GameCreatorStudio({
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
  const [game, setGame] = useState<GamePayload>(() =>
    initialPayload ? (initialPayload as GamePayload) : DEFAULT_GAME
  );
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
      const result = await callStudioApi<GamePayload>('game-creator', q);
      if (result && result.html) {
        setGame(result);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Game creation failed');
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
          title: game.title,
          prompt: prompt || game.title,
          payload: game,
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Gamepad2 className="w-4 h-4 text-blue-600" />
              {game.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {game.genre} · {game.controlsHint}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              className="neu-pill px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              {showCode ? 'Play Game' : 'Inspect Code'}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${game.title.toLowerCase().replace(/\s+/g, '-')}.html`,
                  game.html,
                  'text/html;charset=utf-8'
                )
              }
              className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Game
            </button>
          </div>
        </div>

        {showCode ? (
          <textarea
            value={game.html}
            onChange={(e) => setGame({ ...game, html: e.target.value })}
            aria-label="Game HTML source"
            className="neu-inset w-full h-[460px] rounded-2xl p-4 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
        ) : (
          <iframe
            title="Playable Game Canvas"
            data-testid="game-preview-iframe"
            srcDoc={game.html}
            sandbox="allow-scripts"
            className="w-full h-[470px] rounded-2xl bg-slate-950 border border-slate-800"
          />
        )}
      </div>
    </StudioShell>
  );
}
