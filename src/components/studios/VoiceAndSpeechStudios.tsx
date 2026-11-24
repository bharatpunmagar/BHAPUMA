import { useEffect, useRef, useState } from 'react';
import { Download, Mic, MicOff, Volume2 } from 'lucide-react';
import type { AssistantRunState, HomeOrbMode, SavedCreation, StudioMeta } from '../../types/roshni';
import { playAudioDataUrlOverMedia, playRoshniVoice, primeMediaAudio } from '../../utils/audioPlayer';
import { buildAuthHeaders } from '../../utils/licenseApi';
import { resolveApiUrl } from '../../utils/serverConnection';
import { StudioShell } from '../StudioShell';
import { RoshniOrb } from '../RoshniOrb';

const VOICES: Array<{ id: string; label: string }> = [
  { id: 'Aoede', label: 'Aoede (Female)' },
  { id: 'Kore', label: 'Kore (Female)' },
  { id: 'Leda', label: 'Leda (Female)' },
  { id: 'Zephyr', label: 'Zephyr (Female)' },
  { id: 'Puck', label: 'Puck (Male)' },
  { id: 'Fenrir', label: 'Fenrir (Male)' },
  { id: 'Charon', label: 'Charon (Male)' },
];

export function TtsStudio({
  meta,
  initialPrompt,
  defaultVoiceName = 'Aoede',
  onBack,
  onSaveCreation,
  onThinkingChange,
}: {
  meta: StudioMeta;
  initialPrompt?: string;
  defaultVoiceName?: string;
  onBack: () => void;
  onSaveCreation: (item: Omit<SavedCreation, 'id' | 'createdAt'>) => void;
  onThinkingChange: (busy: boolean) => void;
}) {
  const [prompt, setPrompt] = useState(
    initialPrompt || 'Namaste! Ma ROSHNI hoon, BHARAT PUN MAGAR ra BHAPUMA ko AI Assistant.'
  );
  const [voiceName, setVoiceName] = useState<string>(defaultVoiceName || 'Aoede');
  const [dualMode, setDualMode] = useState(false);
  const [speakerBLine, setSpeakerBLine] = useState(
    'Welcome to BHAPUMA Creation Studio! Say any command to build apps, maps, games, or 3D scenes.'
  );
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const handleSpeak = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    primeMediaAudio();
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      if (dualMode) {
        const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(resolveApiUrl('/api/ai/tts'), {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({
            isStudio: true,
            text: q,
            dualSpeaker: {
              speakerA: 'ROSHNI',
              lineA: q,
              voiceA: voiceName,
              speakerB: 'BHARAT',
              lineB: speakerBLine,
              voiceB: 'Puck',
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'TTS failed');
        setAudioUrl(data.audioDataUrl);
        await playAudioDataUrlOverMedia(data.audioDataUrl);
      } else {
        await playRoshniVoice({
          text: q,
          voiceName,
          onAudioUrl: (url) => setAudioUrl(url),
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'TTS server error (used female voice fallback)');
    } finally {
      setLoading(false);
      onThinkingChange(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !autoRanRef.current) {
      autoRanRef.current = true;
      handleSpeak(initialPrompt);
    }
  }, [initialPrompt]);

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleSpeak}
      loading={loading}
      error={error}
      onBack={onBack}
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: `TTS (${voiceName})`,
          prompt,
          payload: { voiceName, text: prompt },
        })
      }
    >
      <div className="neu-card rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {VOICES.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setVoiceName(v.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  voiceName === v.id ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDualMode((d) => !d)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              dualMode ? 'neu-btn-blue' : 'neu-pill text-slate-800 dark:text-slate-100'
            }`}
          >
            {dualMode ? 'Dual Speaker: ON' : 'Single Speaker'}
          </button>
        </div>

        {dualMode && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Co-Host Reply (Puck)
            </label>
            <input
              type="text"
              value={speakerBLine}
              onChange={(e) => setSpeakerBLine(e.target.value)}
              className="neu-inset w-full rounded-2xl px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => handleSpeak()}
            disabled={loading}
            className="neu-btn-blue px-5 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            {loading ? 'Synthesizing Female WAV...' : 'Generate & Play Voice'}
          </button>

          {audioUrl && (
            <>
              <audio controls src={audioUrl} className="h-10" />
              <a
                href={audioUrl}
                download={`roshni-tts-${voiceName.toLowerCase()}.wav`}
                className="neu-pill px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100"
              >
                <Download className="w-3.5 h-3.5" />
                Download .wav
              </a>
            </>
          )}
        </div>
      </div>
    </StudioShell>
  );
}

export function VoiceAssistantStudio({
  meta,
  runState,
  voiceName = 'Aoede',
  homeOrbMode,
  homeOrbImageUrl,
  homeOrbRingEnabled = true,
  onToggleAssistant,
  onVoiceCommand,
  onTestVoice,
  transcriptLog,
  onBack,
}: {
  meta: StudioMeta;
  runState: AssistantRunState;
  voiceName?: string;
  homeOrbMode?: HomeOrbMode;
  homeOrbImageUrl?: string;
  homeOrbRingEnabled?: boolean;
  onToggleAssistant: () => void;
  onVoiceCommand: (text: string) => void;
  onTestVoice?: () => void;
  transcriptLog: Array<{ id: string; speaker: 'user' | 'roshni'; text: string }>;
  onBack: () => void;
}) {
  const [manualText, setManualText] = useState('');
  const isRunning = runState !== 'idle';

  return (
    <StudioShell
      meta={meta}
      prompt={manualText}
      onPromptChange={setManualText}
      onGenerate={(override) => {
        const q = (override ?? manualText).trim();
        if (!q) return;
        primeMediaAudio();
        onVoiceCommand(q);
        setManualText('');
      }}
      loading={runState === 'thinking'}
      error={null}
      onBack={onBack}
      generateLabel="Send to ROSHNI"
    >
      <div className="grid grid-cols-1 gap-4 items-center">
        <div className="neu-card rounded-3xl p-4 flex flex-col items-center space-y-3">
          <RoshniOrb
            runState={runState}
            onToggle={onToggleAssistant}
            size={156}
            orbMode={homeOrbMode}
            customImageUrl={homeOrbImageUrl}
            ringEnabled={homeOrbRingEnabled}
          />
          <div className="text-center">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              {runState === 'idle'
                ? 'ROSHNI Standby'
                : runState === 'thinking'
                ? 'Thinking...'
                : runState === 'speaking'
                ? 'Speaking...'
                : 'Listening'}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onToggleAssistant}
              data-testid="voice-hub-toggle-btn"
              className={`px-5 py-3 rounded-2xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
                isRunning
                  ? 'bg-rose-600 text-white shadow-lg shadow-rose-500/30'
                  : 'neu-btn-blue'
              }`}
            >
              {isRunning ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {isRunning ? 'Stop ROSHNI' : 'Start Voice Mode'}
            </button>

            {onTestVoice && (
              <button
                type="button"
                onClick={() => {
                  primeMediaAudio();
                  onTestVoice();
                }}
                data-testid="voice-hub-test-btn"
                className="neu-pill px-4 py-3 rounded-2xl text-xs font-bold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-blue-600" />
                Test Voice
              </button>
            )}
          </div>
        </div>

        <div className="neu-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">
              Voice Conversation
            </h2>
          </div>
          <div
            data-testid="voice-hub-transcript"
            className="neu-inset rounded-2xl p-4 h-[290px] overflow-y-auto space-y-2.5"
          >
            {transcriptLog.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Talk naturally (e.g. &ldquo;Kasto chha ROSHNI?&rdquo; or &ldquo;Website bana do BHAPUMA&rdquo;) — conversations stay right here in Voice Mode!
              </p>
            ) : (
              transcriptLog.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-2xl text-xs ${
                    item.speaker === 'user'
                      ? 'bg-blue-600 text-white ml-8'
                      : 'neu-card text-slate-900 dark:text-slate-100 mr-8'
                  }`}
                >
                  <div className="font-semibold mb-0.5">
                    {item.speaker === 'user' ? 'You' : 'ROSHNI'}
                  </div>
                  <div>{item.text}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </StudioShell>
  );
}
