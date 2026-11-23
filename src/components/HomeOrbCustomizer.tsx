import { useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ImagePlus, RotateCcw, Sparkles, X } from 'lucide-react';
import type { HomeOrbMode, RoshniSettings } from '../types/roshni';
import { OFFICIAL_APK_LOGO_URL, OFFICIAL_CROWN_LOGO_URL } from '../utils/studioLogic';
import { RoshniOrb } from './RoshniOrb';

export async function compressGalleryImageToOrbDataUrl(file: File, targetSize = 480): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid photo from your gallery.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Selected image format is not supported.'));
    image.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return rawDataUrl;
  }

  // Center-crop square from user's gallery photo
  const srcMin = Math.min(img.naturalWidth || targetSize, img.naturalHeight || targetSize);
  const sx = Math.max(0, ((img.naturalWidth || srcMin) - srcMin) / 2);
  const sy = Math.max(0, ((img.naturalHeight || srcMin) - srcMin) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, srcMin, srcMin, 0, 0, targetSize, targetSize);

  return canvas.toDataURL('image/jpeg', 0.86);
}

interface HomeOrbCustomizerPanelProps {
  settings: RoshniSettings;
  onUpdate: (patch: Partial<RoshniSettings>) => void;
  compact?: boolean;
}

export function HomeOrbCustomizerPanel({
  settings,
  onUpdate,
  compact = false,
}: HomeOrbCustomizerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentMode: HomeOrbMode = settings.homeOrbMode || 'siri';
  const ringEnabled = settings.homeOrbRingEnabled !== false;

  const handleGalleryChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const dataUrl = await compressGalleryImageToOrbDataUrl(file);
      onUpdate({
        homeOrbMode: 'gallery',
        homeOrbImageUrl: dataUrl,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load gallery photo.');
    } finally {
      inputEl.value = '';
      setBusy(false);
    }
  };

  const presets: Array<{
    id: HomeOrbMode;
    title: string;
    subtitle: string;
    thumbUrl?: string;
  }> = [
    {
      id: 'siri',
      title: 'Siri Wave',
      subtitle: 'Animated Orb',
    },
    {
      id: 'apk-logo',
      title: 'Flag Emblem',
      subtitle: 'BHAPUMA APK',
      thumbUrl: OFFICIAL_APK_LOGO_URL,
    },
    {
      id: 'official-logo',
      title: 'Crown Robot',
      subtitle: 'Official Logo',
      thumbUrl: OFFICIAL_CROWN_LOGO_URL,
    },
  ];

  return (
    <div className="space-y-3.5">
      {/* Live Preview */}
      <div className="neu-inset rounded-2xl p-3 flex flex-col items-center justify-center gap-1.5">
        <RoshniOrb
          runState="idle"
          onToggle={() => {}}
          size={compact ? 118 : 132}
          orbMode={currentMode}
          customImageUrl={settings.homeOrbImageUrl}
          ringEnabled={ringEnabled}
        />
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Home Center Icon Preview
        </span>
      </div>

      {/* Gallery Picker Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleGalleryChange}
        data-testid="home-orb-gallery-input"
        className="hidden"
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          data-testid="home-orb-pick-gallery-btn"
          className="neu-btn-blue flex-1 min-w-[180px] py-2.5 px-4 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <ImagePlus className="w-4 h-4 shrink-0" />
          <span>{busy ? 'Loading Photo...' : 'Select Photo from Gallery'}</span>
        </button>

        {currentMode !== 'siri' && (
          <button
            type="button"
            onClick={() => onUpdate({ homeOrbMode: 'siri' })}
            data-testid="home-orb-reset-btn"
            className="neu-pill py-2.5 px-3.5 rounded-2xl text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-[11px] font-semibold text-rose-600 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Built-in Icon Presets + Saved Gallery Tile */}
      <div className="grid grid-cols-3 gap-2">
        {presets.map((preset) => {
          const active = currentMode === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onUpdate({ homeOrbMode: preset.id })}
              data-testid={`home-orb-preset-${preset.id}`}
              className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 text-center transition-all cursor-pointer ${
                active
                  ? 'neu-card ring-2 ring-blue-500 bg-blue-500/10'
                  : 'neu-inset hover:ring-1 hover:ring-blue-400/50'
              }`}
            >
              <div className="relative w-10 h-10 rounded-full overflow-hidden flex items-center justify-center bg-[#090d1e] shrink-0">
                {preset.thumbUrl ? (
                  <img
                    src={preset.thumbUrl}
                    alt={preset.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-gradient-to-tr from-pink-500 via-violet-500 to-sky-400 flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-white" />
                  </div>
                )}
                {active && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <div className="min-w-0 w-full">
                <div className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                  {preset.title}
                </div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400 truncate">
                  {preset.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Saved Gallery Quick Switch if already uploaded */}
      {settings.homeOrbImageUrl && (
        <button
          type="button"
          onClick={() => onUpdate({ homeOrbMode: 'gallery' })}
          data-testid="home-orb-saved-gallery-btn"
          className={`w-full rounded-2xl px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer ${
            currentMode === 'gallery'
              ? 'neu-card ring-2 ring-blue-500 bg-blue-500/10'
              : 'neu-inset hover:ring-1 hover:ring-blue-400/50'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={settings.homeOrbImageUrl}
              alt="Your Gallery Photo"
              className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-white/30"
            />
            <div className="text-left min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                Your Saved Gallery Photo
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Tap to use on BHAPUMA Home
              </div>
            </div>
          </div>
          {currentMode === 'gallery' && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
        </button>
      )}

      {/* Siri Outer Ring Toggle */}
      <label className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          Glowing Siri Ring Around Home Icon
        </span>
        <input
          type="checkbox"
          checked={ringEnabled}
          onChange={(e) => onUpdate({ homeOrbRingEnabled: e.target.checked })}
          className="w-4 h-4 accent-blue-600 cursor-pointer"
        />
      </label>
    </div>
  );
}

interface HomeOrbCustomizerModalProps {
  open: boolean;
  settings: RoshniSettings;
  onUpdate: (patch: Partial<RoshniSettings>) => void;
  onClose: () => void;
}

export function HomeOrbCustomizerModal({
  open,
  settings,
  onUpdate,
  onClose,
}: HomeOrbCustomizerModalProps) {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="home-orb-customizer-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Customize BHAPUMA Home Icon"
      className="fixed inset-0 z-[9100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[392px] max-h-[88dvh] overflow-y-auto neu-card rounded-3xl p-4 sm:p-5 space-y-3 bg-[#dce7f7] dark:bg-[#131b2e] border border-white/25 dark:border-slate-700/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Customize BHAPUMA Home Icon
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Choose a photo from your gallery or pick an animated icon.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close icon customizer"
            data-testid="home-orb-modal-close-btn"
            className="neu-circle-btn w-8 h-8 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <HomeOrbCustomizerPanel settings={settings} onUpdate={onUpdate} compact />
      </div>
    </div>,
    document.body
  );
}
