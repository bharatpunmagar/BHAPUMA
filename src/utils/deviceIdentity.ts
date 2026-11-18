const STORAGE_KEY = 'roshni_device_token_v1';
const IDB_NAME = 'roshni_identity_db';
const IDB_STORE = 'device_meta';

function djb2Hex(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

function readIdbToken(): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), 350);
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get(STORAGE_KEY);
          getReq.onsuccess = () => {
            window.clearTimeout(timer);
            finish(typeof getReq.result === 'string' ? getReq.result : null);
          };
          getReq.onerror = () => {
            window.clearTimeout(timer);
            finish(null);
          };
        } catch {
          window.clearTimeout(timer);
          finish(null);
        }
      };
      req.onerror = () => {
        window.clearTimeout(timer);
        finish(null);
      };
      req.onblocked = () => {
        window.clearTimeout(timer);
        finish(null);
      };
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

function writeIdbToken(val: string): void {
  if (typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, STORAGE_KEY);
      } catch {
        // ignore
      }
    };
  } catch {
    // ignore
  }
}

export function getHardwareFingerprint(): string {
  if (typeof window === 'undefined') return 'dev_server_env';
  const nav = window.navigator;
  const scr = window.screen;
  let canvasSig = '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.textBaseline = 'top';
      ctx.font = '14px sans-serif';
      ctx.fillStyle = '#2f80ed';
      ctx.fillRect(4, 4, 80, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('ROSHNI-BHAPUMA', 8, 8);
      canvasSig = canvas.toDataURL().slice(-64);
    }
  } catch {
    canvasSig = 'nocanvas';
  }

  const raw = [
    nav.userAgent || '',
    nav.language || '',
    String(nav.hardwareConcurrency || ''),
    String((nav as unknown as { deviceMemory?: number }).deviceMemory || ''),
    String(scr?.width || 0),
    String(scr?.height || 0),
    String(scr?.colorDepth || 0),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    canvasSig,
  ].join('|');

  return `dev_${djb2Hex(raw)}_${djb2Hex(raw.split('').reverse().join(''))}`;
}

let cachedDeviceId: string | null = null;

export async function getPersistentDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;

  const hw = getHardwareFingerprint();
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  if (!stored) {
    stored = await readIdbToken();
  }

  const resolved = stored && /^[a-zA-Z0-9_-]{8,128}$/.test(stored) ? stored : hw;
  cachedDeviceId = resolved;
  try {
    localStorage.setItem(STORAGE_KEY, resolved);
  } catch {
    // ignore
  }
  writeIdbToken(resolved);
  return resolved;
}

export function getDeviceDisplayLabel(): string {
  if (typeof navigator === 'undefined') return 'ROSHNI Client';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) {
    const m = ua.match(/Android\s+([\d.]+);?\s*([^)]+)?\)/i);
    return `Android ${m?.[1] || ''} ${m?.[2]?.split(';')[0]?.trim() || 'Phone'}`.trim().slice(0, 80);
  }
  if (/iPhone|iPad/i.test(ua)) return 'Apple iOS Device';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac/i.test(ua)) return 'Mac Desktop';
  return 'Web Browser';
}

export async function compressImageForFirestore(
  file: File,
  maxBytesLength = 120000
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  if (dataUrl.length <= maxBytesLength && dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image format'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl.slice(0, maxBytesLength);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.78, 0.62, 0.45, 0.3]) {
    const compressed = canvas.toDataURL('image/jpeg', quality);
    if (compressed.length <= maxBytesLength) {
      return compressed;
    }
  }
  // Last fallback shrink
  canvas.width = Math.max(1, Math.round(canvas.width * 0.65));
  canvas.height = Math.max(1, Math.round(canvas.height * 0.65));
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.4).slice(0, maxBytesLength);
}
