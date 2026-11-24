export const DEFAULT_HOSTED_APP_URL =
  'https://ais-pre-xo36l7wzd24nc4jl3auobi-414049238593.asia-northeast1.run.app';

const CUSTOM_SERVER_URL_KEY = 'roshni_custom_server_url_v1';

export function normalizeServerBaseUrl(raw: string): {
  ok: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: true, normalized: '' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      normalized: '',
      error: 'Enter a valid https:// server URL (for example, your published BHAPUMA app URL).',
    };
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (!isHttps && !isLocalHttp) {
    return {
      ok: false,
      normalized: '',
      error: 'Server URL must start with https:// (or http://localhost for local dev).',
    };
  }
  return {
    ok: true,
    normalized: `${parsed.origin}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/+$/, ''),
  };
}

export function getSavedCustomServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const winBridge = (
      window as unknown as {
        BhapumaNativeBridge?: { getCustomServerUrl?: () => string };
      }
    ).BhapumaNativeBridge;
    const nativeUrl = winBridge?.getCustomServerUrl?.();
    if (nativeUrl && nativeUrl.trim()) {
      const check = normalizeServerBaseUrl(nativeUrl);
      if (check.ok && check.normalized) return check.normalized;
    }
    const stored = localStorage.getItem(CUSTOM_SERVER_URL_KEY) || '';
    const check = normalizeServerBaseUrl(stored);
    return check.ok ? check.normalized : '';
  } catch {
    return '';
  }
}

export function saveCustomServerUrl(raw: string): {
  ok: boolean;
  normalized: string;
  error?: string;
} {
  const check = normalizeServerBaseUrl(raw);
  if (!check.ok) return check;
  if (typeof window !== 'undefined') {
    try {
      if (check.normalized) {
        localStorage.setItem(CUSTOM_SERVER_URL_KEY, check.normalized);
      } else {
        localStorage.removeItem(CUSTOM_SERVER_URL_KEY);
      }
      const winBridge = (
        window as unknown as {
          BhapumaNativeBridge?: { setCustomServerUrl?: (url: string) => void };
        }
      ).BhapumaNativeBridge;
      winBridge?.setCustomServerUrl?.(check.normalized);
    } catch {
      // ignore storage/bridge issues
    }
  }
  return check;
}

export function isBundledApkOrigin(locationLike?: {
  protocol?: string;
  hostname?: string;
  port?: string;
}): boolean {
  const loc =
    locationLike ||
    (typeof window !== 'undefined' ? window.location : undefined);
  if (!loc) return false;
  const host = String(loc.hostname || '').toLowerCase();
  const proto = String(loc.protocol || '').toLowerCase();
  if (host === 'bhapuma.app.local') return true;
  if (host === 'gen-lang-client-0825023916.firebaseapp.com' && proto === 'https:') {
    return true;
  }
  if (host === 'localhost' && proto === 'https:' && (!loc.port || loc.port === '443')) {
    return true;
  }
  return false;
}

export function resolveApiUrl(
  apiPath: string,
  options?: {
    locationLike?: { protocol?: string; hostname?: string; port?: string };
    customServerUrl?: string;
  }
): string {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const isBundled = isBundledApkOrigin(options?.locationLike);
  if (!isBundled) {
    return cleanPath;
  }
  const custom =
    options?.customServerUrl !== undefined
      ? normalizeServerBaseUrl(options.customServerUrl).normalized
      : getSavedCustomServerUrl();
  if (custom) {
    return `${custom}${cleanPath}`;
  }
  return cleanPath;
}

export interface ServerHealthSnapshot {
  online: boolean;
  geminiConfigured: boolean;
  model?: string;
  serverUrl: string;
}

export async function probeRoshniServerHealth(
  overrideBaseUrl?: string
): Promise<ServerHealthSnapshot> {
  const base =
    overrideBaseUrl !== undefined
      ? normalizeServerBaseUrl(overrideBaseUrl).normalized
      : isBundledApkOrigin()
        ? getSavedCustomServerUrl()
        : '';
  const target = base ? `${base}/api/health` : '/api/health';

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { online: false, geminiConfigured: false, serverUrl: base || 'local' };
  }

  // If bundled inside APK without a custom server URL yet, local https://localhost/api/health returns 404.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(target, {
      method: 'GET',
      signal: controller.signal,
      credentials: base ? 'omit' : 'include',
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { online: false, geminiConfigured: false, serverUrl: base || 'local' };
    }
    const data = await res.json().catch(() => null);
    const ok = Boolean(data?.ok && data?.brand === 'BHAPUMA');
    return {
      online: ok,
      geminiConfigured: Boolean(data?.geminiConfigured),
      model: typeof data?.model === 'string' ? data.model : undefined,
      serverUrl: base || (typeof window !== 'undefined' ? window.location.origin : ''),
    };
  } catch {
    window.clearTimeout(timer);
    return { online: false, geminiConfigured: false, serverUrl: base || 'local' };
  }
}
