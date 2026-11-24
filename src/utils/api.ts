import { buildAuthHeaders } from './licenseApi';
import { resolveApiUrl } from './serverConnection';

export async function callStudioApi<T = Record<string, unknown>>(
  studioId: string,
  prompt: string,
  context?: unknown
): Promise<T> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/ai/studio'), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({ studioId, prompt, context }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Studio generation failed');
  }
  return data.result as T;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
