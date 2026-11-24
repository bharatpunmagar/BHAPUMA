import { useEffect, useRef, useState } from 'react';
import { Compass, ExternalLink, MapPin, Navigation } from 'lucide-react';
import type { SavedCreation, StudioMeta } from '../../types/roshni';
import { buildAuthHeaders } from '../../utils/licenseApi';
import { resolveApiUrl } from '../../utils/serverConnection';
import { StudioShell } from '../StudioShell';

interface MapPlace {
  title: string;
  uri: string;
  snippets: string[];
}

interface MapsPayload {
  query: string;
  text: string;
  places: MapPlace[];
}

export function MapsExplorerStudio({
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
  const [data, setData] = useState<MapsPayload>(() =>
    initialPayload
      ? (initialPayload as MapsPayload)
      : {
          query: 'Kathmandu & Pokhara landmarks',
          text: 'Search any city, nearby restaurants, trekking routes, or directions. ROSHNI uses server-side Google Maps grounding to return verified places and direct Google Maps links.',
          places: [
            {
              title: 'Kathmandu Durbar Square, Nepal',
              uri: 'https://www.google.com/maps/search/?api=1&query=Kathmandu+Durbar+Square',
              snippets: ['Historic UNESCO heritage plaza in central Kathmandu.'],
            },
            {
              title: 'Phewa Lake, Pokhara, Nepal',
              uri: 'https://www.google.com/maps/search/?api=1&query=Phewa+Lake+Pokhara',
              snippets: ['Scenic lakeside promenade with Annapurna mountain reflections.'],
            },
          ],
        }
  );
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const handleLocate = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      },
      () => {}
    );
  };

  const handleGenerate = async (override?: string) => {
    const q = (override ?? prompt).trim();
    if (!q) return;
    setLoading(true);
    onThinkingChange(true);
    setError(null);
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(resolveApiUrl('/api/ai/maps'), {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ query: q, latLng: coords }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Maps search failed');
      setData({
        query: q,
        text: json.text || '',
        places: Array.isArray(json.places) ? json.places : [],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Maps lookup failed');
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

  const encodedQuery = encodeURIComponent(data.query || 'Kathmandu, Nepal');

  return (
    <StudioShell
      meta={meta}
      prompt={prompt}
      onPromptChange={setPrompt}
      onGenerate={handleGenerate}
      loading={loading}
      error={error}
      onBack={onBack}
      notice="Preview Mode: Live place grounding & verified Google Maps links run directly via ROSHNI AI. Full interactive Google Maps JavaScript vector tiles require a dedicated Maps JS API key."
      onSave={() =>
        onSaveCreation({
          studioId: meta.id,
          title: data.query,
          prompt: prompt || data.query,
          payload: data,
        })
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 neu-card rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-blue-600" />
              {data.query}
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleLocate}
                className="neu-pill px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 text-blue-600" />
                {coords ? `${coords.latitude.toFixed(2)}, ${coords.longitude.toFixed(2)}` : 'Use My GPS'}
              </button>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodedQuery}`}
                target="_blank"
                rel="noopener noreferrer"
                className="neu-btn-blue px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5"
              >
                Open Google Maps
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="neu-inset rounded-2xl p-4 text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap max-h-[380px] overflow-y-auto">
            {data.text}
          </div>
        </div>

        <div className="lg:col-span-5 neu-card rounded-3xl p-4 space-y-3">
          <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            Grounded Places & Routes
          </h3>

          {data.places.length === 0 ? (
            <div className="neu-inset rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-300">
              No direct place pins returned for this query — try searching a city, restaurant, or landmark route.
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.places.map((place, idx) => (
                <div key={`${place.title}-${idx}`} className="neu-inset rounded-2xl p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">{place.title}</div>
                    {place.uri && (
                      <a
                        href={place.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1 shrink-0"
                      >
                        Map
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  {place.snippets.map((snip, sIdx) => (
                    <p key={sIdx} className="text-xs text-slate-600 dark:text-slate-300">
                      {snip}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </StudioShell>
  );
}
