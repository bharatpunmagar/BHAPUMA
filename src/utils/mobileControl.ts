// Hardware & System-level Mobile Control Utilities for ROSHNI (BHAPUMA)

let activeTorchStream: MediaStream | null = null;

export async function setHardwareTorch(enabled: boolean): Promise<{ ok: boolean; mode: 'hardware' | 'screen' }> {
  if (!enabled) {
    if (activeTorchStream) {
      activeTorchStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      activeTorchStream = null;
    }
    return { ok: true, mode: 'hardware' };
  }

  try {
    if (navigator.mediaDevices?.getUserMedia) {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      const track = stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
      if (capabilities?.torch && track) {
        await track.applyConstraints({
          advanced: [{ torch: true } as MediaTrackConstraintSet],
        });
        activeTorchStream = stream;
        return { ok: true, mode: 'hardware' };
      }
      stream.getTracks().forEach((t) => t.stop());
    }
  } catch {
    // Fallback cleanly to screen torch when rear camera torch is unavailable
  }
  return { ok: true, mode: 'screen' };
}

export function triggerMobileVibrate(): boolean {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([140, 70, 140]);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export async function readBatteryReport(): Promise<string> {
  try {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (typeof nav.getBattery === 'function') {
      const b = await nav.getBattery();
      const pct = Math.round(b.level * 100);
      return `Hajur Boss, tapai ko phone ko battery ${pct}% chha ra aile ${b.charging ? 'charging ma chha' : 'charging ma chhaina'}.`;
    }
  } catch {
    // ignore
  }
  return 'Hajur Boss, browser bata direct battery percentage padhna mildaina, tara system ready chha.';
}

export function readNetworkReport(): string {
  try {
    const online = navigator.onLine;
    const conn = (
      navigator as Navigator & {
        connection?: { effectiveType?: string; downlink?: number };
      }
    ).connection;
    if (!online) return 'Hajur Boss, aile tapai ko phone offline chha.';
    const kind = conn?.effectiveType ? conn.effectiveType.toUpperCase() : 'online';
    const speed = conn?.downlink ? ` (${conn.downlink} Mbps)` : '';
    return `Hajur Boss, tapai ko internet ${kind}${speed} ma ramro sanga chaliraheko chha.`;
  } catch {
    return 'Hajur Boss, network connection active chha.';
  }
}

export function triggerExternalUri(uri: string) {
  try {
    const a = document.createElement('a');
    a.href = uri;
    if (uri.startsWith('http')) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch {
    // ignore sandboxed anchor failures
  }
}
