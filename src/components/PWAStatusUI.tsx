import { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        data-testid="pwa-install-btn"
        className="neu-btn-blue px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        Install BHAPUMA App (Offline Ready)
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          data-testid="pwa-ios-install-btn"
          className="neu-pill px-3.5 py-2 rounded-xl text-xs font-bold text-blue-700 dark:text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Install App on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="neu-card rounded-3xl p-5 w-full max-w-sm space-y-3">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Install BHAPUMA on iPhone / iPad
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Tap <strong>Add to Home Screen</strong> for offline access &amp; companion alerts.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="neu-btn-blue w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      data-testid="offline-mode-banner"
      className="fixed bottom-24 inset-x-4 z-40 mx-auto w-fit max-w-[calc(100vw-2rem)] rounded-2xl bg-amber-600/95 text-white px-3 py-1 shadow-lg flex items-center justify-center gap-1.5 text-[10.5px] font-bold pointer-events-none whitespace-nowrap"
    >
      <WifiOff className="w-3 h-3 shrink-0" />
      <span>Offline Mode · Free Voice/Chat &amp; English Alerts Active</span>
    </div>
  );
}
