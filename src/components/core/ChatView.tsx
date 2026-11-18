import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Clock, KeyRound, Lock, MessageSquare, Paperclip, Send, Volume2 } from 'lucide-react';
import { STUDIOS_CATALOG } from '../../data/presets';
import type { EntitlementState } from '../../types/license';
import type { ChatMessage, RoshniRule, RoshniSettings, StudioId } from '../../types/roshni';

interface ChatViewProps {
  messages: ChatMessage[];
  settings: RoshniSettings;
  rules: RoshniRule[];
  entitlement?: EntitlementState | null;
  onOpenLicense?: () => void;
  onSendMessage: (text: string, attachment?: { name: string; mimeType: string; data: string }) => Promise<void>;
  onOpenStudio: (id: StudioId, prompt?: string) => void;
  onSpeakText: (text: string) => Promise<void>;
  isBusy: boolean;
}

export function ChatView({
  messages,
  settings,
  entitlement,
  onOpenLicense,
  onSendMessage,
  onOpenStudio,
  onSpeakText,
  isBusy,
}: ChatViewProps) {
  const isLocked = entitlement ? !entitlement.canUseAi : false;
  const activeLic = entitlement?.activeLicense;
  const aiName = settings.assistantName?.trim() || 'ROSHNI';
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<{ name: string; mimeType: string; data: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isBusy]);

  const handleFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
      setAttachment({
        name: file.name,
        mimeType: file.type || 'text/plain',
        data: base64,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isLocked) {
      onOpenLicense?.();
      return;
    }
    const q = input.trim();
    if (!q && !attachment) return;
    const finalQ = q || `Analyze attached file: ${attachment?.name}`;
    const att = attachment ?? undefined;
    setInput('');
    setAttachment(null);
    await onSendMessage(finalQ, att);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 pt-2 pb-28 min-h-[calc(100vh-74px)] flex flex-col justify-between gap-4">
      {entitlement && (
        <div
          data-testid="chat-entitlement-bar"
          className={`neu-card rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs ${
            isLocked ? 'border border-rose-400/50' : ''
          }`}
        >
          <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 truncate">
            {isLocked ? (
              <Lock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            ) : activeLic ? (
              <KeyRound className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            )}
            <span className="truncate">
              {activeLic
                ? `${activeLic.planName} Plan Active`
                : isLocked
                ? 'Daily 10-min limit reached — Voice & Text locked'
                : `Free Trial: ${entitlement.trial.formattedRemaining} left today (Voice + Text)`}
            </span>
          </span>
          {onOpenLicense && (
            <button
              type="button"
              onClick={onOpenLicense}
              className="neu-btn-blue px-2.5 py-1 rounded-xl text-[10px] font-bold shrink-0 cursor-pointer"
            >
              {activeLic ? 'License' : isLocked ? 'Activate / Upgrade' : 'Upgrade'}
            </button>
          )}
        </div>
      )}

      {messages.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-12 space-y-3">
          <div className="w-12 h-12 rounded-2xl neu-card flex items-center justify-center text-slate-500 dark:text-slate-300">
            <MessageSquare className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 max-w-xs leading-relaxed">
            {aiName} se kuchh bhi poochho — text likho, ya image / PDF / .md file bhejo.
          </p>
        </div>
      ) : (
        <div className="flex-1 space-y-3 overflow-y-auto pr-1">
          {messages.map((m) => {
            const studio = m.detectedStudioId
              ? STUDIOS_CATALOG.find((s) => s.id === m.detectedStudioId)
              : null;
            return (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-3xl px-4 py-3 text-sm space-y-2 ${
                    m.role === 'user'
                      ? 'neu-btn-blue text-white'
                      : 'neu-card text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {m.attachmentName && (
                    <div className="text-[11px] opacity-80 font-mono">
                      Attachment: {m.attachmentName}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>

                  {m.role === 'assistant' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onSpeakText(m.text)}
                        className="neu-pill px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3 text-blue-600" />
                        Sunao
                      </button>

                      {studio && (
                        <button
                          type="button"
                          onClick={() => onOpenStudio(studio.id, m.detectedPrompt)}
                          className="neu-btn-blue px-3 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          Open in {studio.shortTitle}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isBusy && (
            <div className="neu-card rounded-3xl px-4 py-3 text-xs text-slate-600 dark:text-slate-300 w-fit">
              {aiName} soch rahi/raha hai...
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      <div className="space-y-2">
        {attachment && (
          <div className="neu-pill px-3 py-1.5 rounded-full text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center justify-between w-fit gap-3">
            <span>Attached: {attachment.name}</span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              className="text-rose-600 font-bold cursor-pointer"
            >
              Remove
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="neu-inset rounded-full px-3 py-2 flex items-center gap-2">
          <label
            aria-label="Attach file to chat"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer shrink-0"
          >
            <Paperclip className="w-4 h-4" />
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf,.md,.txt,.csv,.json"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <input
            type="text"
            value={input}
            disabled={isLocked}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isLocked
                ? 'Daily 10-min limit finished. Activate License Key to continue...'
                : `${aiName} se kuch bhi poochho...`
            }
            aria-label={`Chat message to ${aiName}`}
            data-testid="chat-message-input"
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none min-w-0 disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={isBusy || isLocked}
            aria-label="Send message"
            data-testid="chat-send-btn"
            className="neu-circle-btn w-10 h-10 rounded-full flex items-center justify-center text-blue-600 dark:text-sky-400 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
