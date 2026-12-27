import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Calendar, Crosshair, RefreshCw, Search, Train, X } from 'lucide-react';
import {
  POPULAR_TRAINS,
  fetchLiveNetworkMap,
  fetchLiveTrainStatus,
  fetchTrainRouteGeoJson,
  formatDelayLabel,
  formatRunningStatus,
  getTodayIstIsoDate,
  isValidTrainNumber,
  searchTrains,
} from '../lib/lokoApi';
import {
  LiveMapMeta,
  LiveMapTrain,
  LiveTrainStatusResponse,
  LokoApiError,
  TrainRouteGeoJson,
  TrainSearchSuggestion,
} from '../types/railway';
import { ErrorBanner } from './ErrorBanner';

interface LiveMapViewProps {
  initialTrainNumber: string;
  initialDate: string;
  initialAutoFetchKey: number;
  isVisible: boolean;
  onTrackLiveTrain: (trainNumber: string, dateIso: string) => void;
}

type MapMode = 'route' | 'network';
type DelayFilter = 'all' | 'ontime' | 'late15' | 'late60';

function getDelayColor(delayMins: number): string {
  if (delayMins <= 5) return '#15803D';
  if (delayMins <= 60) return '#D97706';
  return '#DC2626';
}

function createPopupElement(
  title: string,
  subtitle: string,
  metaLines: string[],
  actionLabel?: string,
  onAction?: () => void
): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'space-y-1.5 min-w-[180px]';

  const h = document.createElement('div');
  h.className = 'text-sm font-bold text-[#0F172A]';
  h.textContent = title;
  wrap.appendChild(h);

  if (subtitle) {
    const sub = document.createElement('div');
    sub.className = 'text-xs font-medium text-[#526071]';
    sub.textContent = subtitle;
    wrap.appendChild(sub);
  }

  for (const line of metaLines) {
    if (!line) continue;
    const p = document.createElement('div');
    p.className = 'text-xs font-mono text-[#334155] tabular-nums';
    p.textContent = line;
    wrap.appendChild(p);
  }

  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'mt-2 w-full rounded-md bg-[#1560BD] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F4F9E] cursor-pointer';
    btn.textContent = actionLabel;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      onAction();
    });
    wrap.appendChild(btn);
  }

  return wrap;
}

export function LiveMapView({
  initialTrainNumber,
  initialDate,
  initialAutoFetchKey,
  isVisible,
  onTrackLiveTrain,
}: LiveMapViewProps) {
  const todayIst = useMemo(() => getTodayIstIsoDate(), []);
  const [mode, setMode] = useState<MapMode>('route');

  // Route mode state
  const [trainInput, setTrainInput] = useState(initialTrainNumber || '12841');
  const [dateInput, setDateInput] = useState(initialDate || todayIst);
  const [activeRouteTrain, setActiveRouteTrain] = useState<string | null>(null);
  const [routeGeo, setRouteGeo] = useState<TrainRouteGeoJson | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveTrainStatusResponse | null>(null);
  const [suggestions, setSuggestions] = useState<TrainSearchSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Network mode state
  const [networkTrains, setNetworkTrains] = useState<LiveMapTrain[]>([]);
  const [networkMeta, setNetworkMeta] = useState<LiveMapMeta | null>(null);
  const [delayFilter, setDelayFilter] = useState<DelayFilter>('all');
  const [networkQuery, setNetworkQuery] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LokoApiError | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const skipSuggestRef = useRef(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [22.5, 80.0],
      zoom: 5,
      zoomControl: true,
      preferCanvas: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map);

    canvasRendererRef.current = L.canvas({ padding: 0.5 });
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      canvasRendererRef.current = null;
    };
  }, []);

  // Refresh map size whenever tab becomes visible
  useEffect(() => {
    if (isVisible && mapRef.current) {
      window.setTimeout(() => {
        mapRef.current?.invalidateSize();
      }, 60);
    }
  }, [isVisible]);

  // Outside click for autocomplete
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Train search autocomplete
  useEffect(() => {
    if (mode !== 'route') return;
    if (skipSuggestRef.current) {
      skipSuggestRef.current = false;
      return;
    }
    const q = trainInput.trim();
    if (q.length < 2 || (isValidTrainNumber(q) && q === activeRouteTrain)) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchTrains(q);
        setSuggestions(res);
        setShowSuggestions(res.length > 0);
      } catch {
        setSuggestions([]);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [trainInput, activeRouteTrain, mode]);

  const loadRouteAndLive = async (trainNo: string, dateIso: string) => {
    const clean = trainNo.trim();
    setError(null);
    setShowSuggestions(false);
    setLoading(true);
    setActiveRouteTrain(clean);

    try {
      const [geo, live] = await Promise.all([
        fetchTrainRouteGeoJson(clean),
        fetchLiveTrainStatus(clean, dateIso).catch((err) => {
          if (err instanceof LokoApiError && err.code === 'BLOCKED') throw err;
          return null;
        }),
      ]);

      if (!geo && !live) {
        throw new LokoApiError(
          `Could not find map route or live position for train ${clean}.`,
          'NOT_FOUND'
        );
      }

      setRouteGeo(geo);
      setLiveStatus(live);
    } catch (err) {
      setError(
        err instanceof LokoApiError
          ? err
          : new LokoApiError('Unable to load train map data.', 'API')
      );
    } finally {
      setLoading(false);
    }
  };

  const loadNetworkMap = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetchLiveNetworkMap();
      setNetworkTrains(res.trains);
      setNetworkMeta(res.meta || null);
    } catch (err) {
      setError(
        err instanceof LokoApiError
          ? err
          : new LokoApiError('Unable to load live network map right now.', 'API')
      );
    } finally {
      setLoading(false);
    }
  };

  // Auto-load when navigated from Schedule/Live Status
  useEffect(() => {
    if (initialAutoFetchKey > 0 && initialTrainNumber) {
      setMode('route');
      skipSuggestRef.current = true;
      setTrainInput(initialTrainNumber);
      const targetDate = initialDate || todayIst;
      setDateInput(targetDate);
      loadRouteAndLive(initialTrainNumber, targetDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAutoFetchKey]);

  // Load initial data when first entering Live Map tab
  useEffect(() => {
    if (!isVisible) return;
    if (mode === 'route' && !activeRouteTrain && !loading && !error) {
      loadRouteAndLive(trainInput || '12841', dateInput || todayIst);
    } else if (mode === 'network' && networkTrains.length === 0 && !loading && !error) {
      loadNetworkMap();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, mode]);

  const filteredNetworkTrains = useMemo(() => {
    const q = networkQuery.trim().toLowerCase();
    return networkTrains.filter((t) => {
      if (delayFilter === 'ontime' && t.delayMins > 5) return false;
      if (delayFilter === 'late15' && t.delayMins < 15) return false;
      if (delayFilter === 'late60' && t.delayMins < 60) return false;
      if (q) {
        return (
          t.trainNo.toLowerCase().includes(q) ||
          t.curStn.toLowerCase().includes(q) ||
          t.nextStn.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [networkTrains, delayFilter, networkQuery]);

  // Render map layers
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerGroupRef.current;
    const renderer = canvasRendererRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    if (mode === 'route') {
      const boundsPoints: L.LatLngExpression[] = [];

      if (routeGeo?.features) {
        for (const feature of routeGeo.features) {
          const geom = feature.geometry;
          const props = feature.properties || {};

          if (geom?.type === 'LineString' && Array.isArray(geom.coordinates)) {
            const latLngs = (geom.coordinates as number[][])
              .filter((c) => Array.isArray(c) && c.length >= 2)
              .map(([lng, lat]) => [lat, lng] as [number, number]);

            if (latLngs.length > 1) {
              L.polyline(latLngs, {
                color: '#1560BD',
                weight: 4,
                opacity: 0.85,
              }).addTo(layer);
              boundsPoints.push(...latLngs);
            }
          } else if (geom?.type === 'Point' && Array.isArray(geom.coordinates)) {
            const [lng, lat] = geom.coordinates as number[];
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
            const isStop = Boolean(props.is_stop);
            if (!isStop) continue;

            const name = String(props.name || props.code || 'Station');
            const code = String(props.code || '');
            const arr = props.arr_time ? `Arr: ${String(props.arr_time)}` : '';
            const dep = props.dep_time ? `Dep: ${String(props.dep_time)}` : '';
            const km = props.km !== undefined ? `${Math.round(Number(props.km))} km` : '';

            const marker = L.circleMarker([lat, lng], {
              radius: 5,
              fillColor: '#FFFFFF',
              color: '#0F172A',
              weight: 2,
              fillOpacity: 1,
            });
            marker.bindPopup(
              createPopupElement(
                `${name} (${code})`,
                km ? `Distance: ${km}` : 'Scheduled halt',
                [arr, dep].filter(Boolean)
              )
            );
            marker.addTo(layer);
            boundsPoints.push([lat, lng]);
          }
        }
      }

      // Live train marker
      if (
        liveStatus &&
        Number.isFinite(Number(liveStatus.lat)) &&
        Number.isFinite(Number(liveStatus.lng))
      ) {
        const tLat = Number(liveStatus.lat);
        const tLng = Number(liveStatus.lng);
        const delayText = formatDelayLabel(liveStatus.delay).text;
        const statusInfo = formatRunningStatus(
          liveStatus.running_status || liveStatus['running status']
        );

        const icon = L.divIcon({
          className: 'railpulse-train-marker',
          html: `<div style="width:20px;height:20px;border-radius:9999px;background:#0F172A;border:3px solid #FFFFFF;box-shadow:0 2px 10px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;"><span style="width:6px;height:6px;border-radius:9999px;background:#38BDF8;"></span></div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });

        const trainMarker = L.marker([tLat, tLng], { icon, zIndexOffset: 1000 });
        trainMarker.bindPopup(
          createPopupElement(
            `${activeRouteTrain || ''} ${liveStatus.train_name || ''}`.trim(),
            `${statusInfo.label}${liveStatus.curStn ? ` · Near ${liveStatus.curStn}` : ''}`,
            [`Schedule: ${delayText}`, liveStatus.lastUpdated ? `Updated: ${liveStatus.lastUpdated}` : ''].filter(Boolean),
            'Open Live Timetable',
            () => onTrackLiveTrain(activeRouteTrain || trainInput, dateInput)
          )
        );
        trainMarker.addTo(layer);
        boundsPoints.push([tLat, tLng]);
      }

      if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 11 });
      } else if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 10);
      }
    } else {
      // Network mode: draw filtered trains on canvas renderer
      const pointsToShow = filteredNetworkTrains.slice(0, 2500);
      for (const t of pointsToShow) {
        const color = getDelayColor(t.delayMins);
        const marker = L.circleMarker([t.lat, t.lng], {
          renderer: renderer || undefined,
          radius: 4.5,
          fillColor: color,
          color: '#FFFFFF',
          weight: 0.75,
          fillOpacity: 0.88,
        });

        marker.on('click', () => {
          const delayLabel = formatDelayLabel(t.delayMins).text;
          const popupContent = createPopupElement(
            `Train ${t.trainNo}`,
            t.curStn && t.nextStn ? `${t.curStn} → ${t.nextStn}` : t.curStn || 'Running',
            [
              `Delay: ${delayLabel}`,
              t.speed > 0 ? `Speed: ${Math.round(t.speed)} km/h` : '',
              t.isLive ? 'Live GPS report' : 'Estimated position',
            ].filter(Boolean),
            'Track Live Status',
            () => onTrackLiveTrain(t.trainNo, todayIst)
          );
          L.popup().setLatLng([t.lat, t.lng]).setContent(popupContent).openOn(map);
        });
        marker.addTo(layer);
      }

      if (networkQuery.trim() && pointsToShow.length > 0 && pointsToShow.length <= 20) {
        const pts = pointsToShow.map((t) => [t.lat, t.lng] as [number, number]);
        map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 10 });
      }
    }
  }, [
    mode,
    routeGeo,
    liveStatus,
    activeRouteTrain,
    filteredNetworkTrains,
    networkQuery,
    dateInput,
    trainInput,
    todayIst,
    onTrackLiveTrain,
  ]);

  const handleRouteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = trainInput.trim();
    const numMatch = raw.match(/^(\d{4,5})/);
    if (numMatch) {
      loadRouteAndLive(numMatch[1], dateInput);
      return;
    }
    if (suggestions.length > 0) {
      skipSuggestRef.current = true;
      setTrainInput(suggestions[0].trainNumber);
      loadRouteAndLive(suggestions[0].trainNumber, dateInput);
      return;
    }
    if (raw.length >= 2) {
      try {
        const matched = await searchTrains(raw);
        if (matched.length > 0) {
          skipSuggestRef.current = true;
          setTrainInput(matched[0].trainNumber);
          loadRouteAndLive(matched[0].trainNumber, dateInput);
          return;
        }
      } catch {
        // fall through
      }
    }
    loadRouteAndLive(raw, dateInput);
  };

  const handleCenterOnTrain = () => {
    if (
      mapRef.current &&
      liveStatus &&
      Number.isFinite(Number(liveStatus.lat)) &&
      Number.isFinite(Number(liveStatus.lng))
    ) {
      mapRef.current.setView([Number(liveStatus.lat), Number(liveStatus.lng)], 10, {
        animate: true,
      });
    }
  };

  const liveDelay = formatDelayLabel(liveStatus?.delay);
  const liveStatusInfo = formatRunningStatus(
    liveStatus?.running_status || liveStatus?.['running status']
  );

  return (
    <div className="space-y-6">
      {/* Intro */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-4">
            <h1
              className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-bold tracking-tight text-[#0F172A] leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Live Train Map
            </h1>
            <a
              href="https://loko.devh.in"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-[#526071] hover:text-[#1560BD] transition-colors"
            >
              Train data by Loko
            </a>
          </div>
          <p className="max-w-2xl text-sm text-[#526071]">
            Track a single train on its exact railway line or browse all running trains across
            India.
          </p>
        </div>

        {/* Mode Switch */}
        <div className="flex items-center gap-1 rounded-lg bg-[#E2E8F0] p-1 self-start shrink-0">
          <button
            type="button"
            onClick={() => {
              setMode('route');
              setError(null);
            }}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'route'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Single Train Route
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('network');
              setError(null);
            }}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'network'
                ? 'bg-white text-[#0F172A] shadow-sm'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            All India Live
          </button>
        </div>
      </section>

      {/* Controls */}
      <section className="rounded-xl border border-[#E2E6EC] bg-white p-4 sm:p-5">
        {mode === 'route' ? (
          <div className="space-y-3">
            <form
              onSubmit={handleRouteSubmit}
              className="grid gap-3 md:grid-cols-[1fr_200px_auto] md:items-end"
            >
              <div ref={searchBoxRef} className="relative space-y-1">
                <label htmlFor="map-train-input" className="block text-xs font-semibold text-[#334155]">
                  Train number or name
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="map-train-input"
                    type="text"
                    value={trainInput}
                    onChange={(e) => setTrainInput(e.target.value)}
                    onFocus={() => {
                      if (suggestions.length > 0) setShowSuggestions(true);
                    }}
                    placeholder="e.g. 12841 or Coromandal"
                    autoComplete="off"
                    className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-8 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
                  />
                  {trainInput && (
                    <button
                      type="button"
                      onClick={() => setTrainInput('')}
                      aria-label="Clear train input"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {showSuggestions && suggestions.length > 0 && (
                  <ul
                    role="listbox"
                    className="absolute left-0 right-0 top-[calc(100%+4px)] z-[1000] max-h-56 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg"
                  >
                    {suggestions.map((item) => (
                      <li key={item.trainNumber}>
                        <button
                          type="button"
                          onClick={() => {
                            skipSuggestRef.current = true;
                            setTrainInput(item.trainNumber);
                            setShowSuggestions(false);
                            loadRouteAndLive(item.trainNumber, dateInput);
                          }}
                          className="flex w-full items-center justify-between px-3.5 py-2 text-left text-sm hover:bg-[#F1F5F9] cursor-pointer"
                        >
                          <span className="truncate font-medium text-[#0F172A]">{item.trainName}</span>
                          <span className="font-mono text-xs text-[#526071] tabular-nums">
                            {item.trainNumber}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="map-date-input" className="block text-xs font-semibold text-[#334155]">
                  Start date
                </label>
                <div className="relative">
                  <Calendar
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="map-date-input"
                    type="date"
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="h-10 rounded-lg bg-[#1F8A3D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#197332] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {loading ? 'Loading…' : 'Show on Map'}
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F1F5F9] pt-3 text-xs text-[#64748B]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Popular:</span>
                {POPULAR_TRAINS.map((p) => (
                  <button
                    key={p.trainNumber}
                    type="button"
                    onClick={() => {
                      skipSuggestRef.current = true;
                      setTrainInput(p.trainNumber);
                      loadRouteAndLive(p.trainNumber, dateInput);
                    }}
                    className="font-mono font-medium text-[#334155] underline decoration-[#CBD5E1] underline-offset-4 hover:text-[#1560BD] cursor-pointer"
                  >
                    {p.trainNumber}
                  </button>
                ))}
              </div>

              {liveStatus && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[#0F172A] font-medium">
                    {liveStatus.train_name} · {liveStatusInfo.label}
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      liveDelay.tone === 'ontime' || liveDelay.tone === 'early'
                        ? 'text-[#15803D]'
                        : liveDelay.tone === 'minor'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]'
                    }`}
                  >
                    {liveDelay.text}
                  </span>
                  {Number.isFinite(Number(liveStatus.lat)) && (
                    <button
                      type="button"
                      onClick={handleCenterOnTrain}
                      className="inline-flex items-center gap-1 font-medium text-[#1560BD] hover:underline underline-offset-4 cursor-pointer"
                    >
                      <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                      Center on Train
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F1F5F9] p-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'ontime', label: 'On Time' },
                    { id: 'late15', label: 'Late 15m+' },
                    { id: 'late60', label: 'Late 1h+' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDelayFilter(item.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      delayFilter === item.id
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#526071] hover:text-[#0F172A]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={networkQuery}
                  onChange={(e) => setNetworkQuery(e.target.value)}
                  placeholder="Train no. or station…"
                  aria-label="Filter map trains by train number or station code"
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-8 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1560BD] focus:outline-none"
                />
                {networkQuery && (
                  <button
                    type="button"
                    onClick={() => setNetworkQuery('')}
                    aria-label="Clear map search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#526071]">
              <span className="font-mono tabular-nums text-[#0F172A] font-medium">
                {filteredNetworkTrains.length.toLocaleString('en-IN')} shown
                {networkMeta?.running ? ` / ${networkMeta.running.toLocaleString('en-IN')} running` : ''}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#15803D]" aria-hidden="true" />
                On time
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" aria-hidden="true" />
                6–60m
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
                60m+
              </span>
              <button
                type="button"
                onClick={loadNetworkMap}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>
        )}
      </section>

      {error && (
        <ErrorBanner
          error={error}
          onRetry={
            mode === 'route'
              ? () => loadRouteAndLive(trainInput, dateInput)
              : loadNetworkMap
          }
        />
      )}

      {/* Map Canvas Container */}
      <section className="relative overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#E2E8F0]">
        <div
          ref={mapContainerRef}
          className="h-[440px] w-full sm:h-[540px] lg:h-[600px]"
          aria-label="Interactive live train map"
        />

        {loading && (
          <div className="pointer-events-none absolute right-4 top-4 z-[500] inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white/95 px-3 py-1.5 text-xs font-medium text-[#0F172A] shadow-sm">
            <Train className="h-3.5 w-3.5 text-[#1560BD]" aria-hidden="true" />
            Updating map…
          </div>
        )}
      </section>
    </div>
  );
}
