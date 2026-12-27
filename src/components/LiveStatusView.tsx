import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Calendar,
  CalendarDays,
  Map,
  RefreshCw,
  Search,
  Train,
  X,
} from 'lucide-react';
import {
  POPULAR_TRAINS,
  fetchLiveTrainStatus,
  fetchTrainPunctuality,
  formatDelayLabel,
  formatMinutes,
  formatReadableIsoDate,
  formatRunningStatus,
  getTodayIstIsoDate,
  isValidTrainNumber,
  offsetIsoDate,
  resolveStationNames,
  searchTrains,
} from '../lib/lokoApi';
import {
  LiveTrainStatusResponse,
  LokoApiError,
  SavedTrainItem,
  TrainPunctualityResponse,
  TrainScheduleStop,
  TrainSearchSuggestion,
} from '../types/railway';
import { ErrorBanner } from './ErrorBanner';

interface LiveStatusViewProps {
  initialTrainNumber: string;
  initialDate: string;
  initialAutoFetchKey: number;
  savedTrains: SavedTrainItem[];
  onToggleSave: (item: Omit<SavedTrainItem, 'savedAt'>) => void;
  onRecordRecent: (entry: {
    trainNumber: string;
    trainName?: string;
    date: string;
    source?: string;
    destination?: string;
  }) => void;
  onViewRouteMap: (trainNumber: string, dateIso: string) => void;
  onViewSchedule: (trainNumber: string) => void;
}

type StopFilter = 'all' | 'upcoming' | 'passed';

function formatDisruptionValue(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string' && val.trim()) return val.trim();
  if (Array.isArray(val)) {
    const parts = val
      .map((item) => formatDisruptionValue(item))
      .filter((s): s is string => Boolean(s));
    return parts.length > 0 ? parts.join(' · ') : null;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const summaryParts = [
      obj.message,
      obj.reason,
      obj.status,
      obj.description,
      obj.from && obj.to ? `${String(obj.from)} to ${String(obj.to)}` : null,
      obj.new_time || obj.rescheduled_time
        ? `Rescheduled: ${String(obj.new_time || obj.rescheduled_time)}`
        : null,
    ].filter((x) => typeof x === 'string' && x.trim()) as string[];
    if (summaryParts.length > 0) return summaryParts.join(' — ');
  }
  return null;
}

export function LiveStatusView({
  initialTrainNumber,
  initialDate,
  initialAutoFetchKey,
  savedTrains,
  onToggleSave,
  onRecordRecent,
  onViewRouteMap,
  onViewSchedule,
}: LiveStatusViewProps) {
  const todayIst = useMemo(() => getTodayIstIsoDate(), []);
  const yesterdayIst = useMemo(() => offsetIsoDate(todayIst, -1), [todayIst]);
  const twoDaysAgoIst = useMemo(() => offsetIsoDate(todayIst, -2), [todayIst]);

  const [trainInput, setTrainInput] = useState(initialTrainNumber || '12841');
  const [dateInput, setDateInput] = useState(initialDate || todayIst);
  const [activeQuery, setActiveQuery] = useState<{ trainNumber: string; date: string } | null>(
    null
  );
  const [data, setData] = useState<LiveTrainStatusResponse | null>(null);
  const [punctuality, setPunctuality] = useState<TrainPunctualityResponse | null>(null);
  const [stationMap, setStationMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LokoApiError | null>(null);

  const [suggestions, setSuggestions] = useState<TrainSearchSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingTrains, setSearchingTrains] = useState(false);

  const [stopFilter, setStopFilter] = useState<StopFilter>('all');
  const [stationQuery, setStationQuery] = useState('');
  const [showPassing, setShowPassing] = useState(false);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const skipNextSuggestRef = useRef(false);
  const currentRowRef = useRef<HTMLTableRowElement | null>(null);

  const runLookup = async (trainNo: string, date: string) => {
    const cleanTrain = trainNo.trim();
    const cleanDate = date.trim();
    setError(null);
    setShowSuggestions(false);
    setLoading(true);
    setPunctuality(null);
    setActiveQuery({ trainNumber: cleanTrain, date: cleanDate });

    try {
      const result = await fetchLiveTrainStatus(cleanTrain, cleanDate);
      setData(result);
      setStopFilter('all');
      setStationQuery('');

      onRecordRecent({
        trainNumber: cleanTrain,
        trainName: result.train_name,
        date: cleanDate,
        source: result.source_station,
        destination: result.destination_station,
      });

      const codes = new Set<string>();
      if (result.source_station) codes.add(result.source_station);
      if (result.destination_station) codes.add(result.destination_station);
      if (result.curStn) codes.add(result.curStn);
      for (const s of result.days_schedule || []) {
        if (s.station_code) codes.add(s.station_code);
      }

      resolveStationNames(Array.from(codes)).then((resolved) => {
        if (Object.keys(resolved).length > 0) {
          setStationMap((prev) => ({ ...prev, ...resolved }));
        }
      });

      fetchTrainPunctuality(cleanTrain, 90).then((pStats) => {
        setPunctuality(pStats);
      });
    } catch (err) {
      setData(null);
      if (err instanceof LokoApiError) {
        setError(err);
      } else {
        setError(new LokoApiError('Something went wrong while loading train status.', 'API'));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialAutoFetchKey > 0 && initialTrainNumber) {
      skipNextSuggestRef.current = true;
      setTrainInput(initialTrainNumber);
      const targetDate = initialDate || todayIst;
      setDateInput(targetDate);
      runLookup(initialTrainNumber, targetDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAutoFetchKey]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      return;
    }
    const q = trainInput.trim();
    if (q.length < 2 || (isValidTrainNumber(q) && q === activeQuery?.trainNumber)) {
      setSuggestions([]);
      setSearchingTrains(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearchingTrains(true);
      try {
        const res = await searchTrains(q);
        setSuggestions(res);
        setShowSuggestions(res.length > 0);
      } catch {
        setSuggestions([]);
      } finally {
        setSearchingTrains(false);
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [trainInput, activeQuery?.trainNumber]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = trainInput.trim();
    const numericMatch = raw.match(/^(\d{4,5})/);
    if (numericMatch) {
      runLookup(numericMatch[1], dateInput);
      return;
    }
    if (suggestions.length > 0) {
      handleSelectSuggestion(suggestions[0]);
      return;
    }
    if (raw.length >= 2) {
      try {
        const matched = await searchTrains(raw);
        if (matched.length > 0) {
          handleSelectSuggestion(matched[0]);
          return;
        }
      } catch {
        // Fall through to validation error
      }
    }
    runLookup(raw, dateInput);
  };

  const handleSelectSuggestion = (item: TrainSearchSuggestion) => {
    skipNextSuggestRef.current = true;
    setTrainInput(item.trainNumber);
    setShowSuggestions(false);
    setSuggestions([]);
    runLookup(item.trainNumber, dateInput);
  };

  const handleQuickPreset = (item: TrainSearchSuggestion) => {
    skipNextSuggestRef.current = true;
    setTrainInput(item.trainNumber);
    runLookup(item.trainNumber, dateInput);
  };

  const getStationLabel = (code?: string, inlineName?: string) => {
    if (!code) return '—';
    const upper = code.toUpperCase();
    return inlineName?.trim() || stationMap[upper] || upper;
  };

  const scheduleRows = useMemo<TrainScheduleStop[]>(() => {
    if (!data?.days_schedule) return [];
    return showPassing
      ? data.days_schedule
      : data.days_schedule.filter((s) => s.stops !== false);
  }, [data?.days_schedule, showPassing]);

  const passingCount = useMemo(() => {
    if (!data?.days_schedule) return 0;
    return data.days_schedule.filter((s) => s.stops === false).length;
  }, [data?.days_schedule]);

  const currentStationIndex = useMemo(() => {
    if (!data?.curStn || scheduleRows.length === 0) return -1;
    const upperCur = data.curStn.toUpperCase();
    return scheduleRows.findIndex((s) => s.station_code?.toUpperCase() === upperCur);
  }, [data?.curStn, scheduleRows]);

  const filteredStops = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    return scheduleRows
      .map((stop, idx) => ({ stop, idx }))
      .filter(({ stop, idx }) => {
        if (
          stopFilter === 'passed' &&
          !stop.departed &&
          !(currentStationIndex >= 0 && idx < currentStationIndex)
        ) {
          return false;
        }
        if (stopFilter === 'upcoming' && stop.departed) {
          return false;
        }
        if (q) {
          const code = (stop.station_code || '').toLowerCase();
          const name = (
            stop.station_name ||
            stationMap[stop.station_code?.toUpperCase() || ''] ||
            ''
          ).toLowerCase();
          return code.includes(q) || name.includes(q);
        }
        return true;
      });
  }, [scheduleRows, stopFilter, stationQuery, stationMap, currentStationIndex]);

  const progressStats = useMemo(() => {
    if (!data?.days_schedule || data.days_schedule.length === 0) {
      return { percent: 0, coveredKm: 0, totalKm: data?.distance || 0 };
    }
    const allStops = data.days_schedule;
    const totalKm =
      data.distance && data.distance > 0
        ? data.distance
        : allStops[allStops.length - 1]?.distance || 0;
    const statusNorm = (data.running_status || data['running status'] || '').toLowerCase();
    if (statusNorm === 'end') {
      return { percent: 100, coveredKm: Math.round(totalKm), totalKm: Math.round(totalKm) };
    }
    if (statusNorm === 'not_started' || statusNorm === 'cancelled') {
      return { percent: 0, coveredKm: 0, totalKm: Math.round(totalKm) };
    }
    const upperCur = data.curStn?.toUpperCase();
    const curStop = upperCur
      ? allStops.find((s) => s.station_code?.toUpperCase() === upperCur)
      : undefined;
    const coveredKm = curStop?.distance ? Math.round(curStop.distance) : 0;
    const percent =
      totalKm > 0 ? Math.min(100, Math.max(2, Math.round((coveredKm / totalKm) * 100))) : 0;
    return { percent, coveredKm, totalKm: Math.round(totalKm) };
  }, [data]);

  const runningInfo = formatRunningStatus(data?.running_status || data?.['running status']);
  const delayInfo = formatDelayLabel(data?.delay);
  const cancelledNotice = formatDisruptionValue(data?.cancelled_info);
  const rescheduledNotice = formatDisruptionValue(data?.rescheduled_info);

  const isSaved = activeQuery
    ? savedTrains.some(
        (t) => t.trainNumber === activeQuery.trainNumber && t.date === activeQuery.date
      )
    : false;

  const dateChoices = [
    { label: '2 days ago', value: twoDaysAgoIst },
    { label: 'Yesterday', value: yesterdayIst },
    { label: 'Today', value: todayIst },
  ];

  const scrollToCurrentStop = () => {
    setStopFilter('all');
    setStationQuery('');
    window.requestAnimationFrame(() => {
      currentRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  return (
    <div className="space-y-8">
      {/* Page Intro */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h1
            className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-bold tracking-tight text-[#0F172A] leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Live Train Status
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
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
          Search by train number or train name to check live location, delay, platform numbers, and
          stop-by-stop timetable estimates.
        </p>
      </section>

      {/* Search Form Card */}
      <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6">
        <form
          onSubmit={handleSubmit}
          className="grid gap-4 md:grid-cols-[1fr_220px_auto] md:items-end"
        >
          <div ref={searchBoxRef} className="relative space-y-1.5">
            <label htmlFor="train-input" className="block text-xs font-semibold text-[#334155]">
              Train number or name
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="train-input"
                type="text"
                value={trainInput}
                onChange={(e) => setTrainInput(e.target.value)}
                onFocus={() => {
                  if (suggestions.length > 0) setShowSuggestions(true);
                }}
                placeholder="e.g. 12841 or Coromandal"
                autoComplete="off"
                className="h-11 w-full rounded-lg border border-[#CBD5E1] bg-white pl-10 pr-9 text-sm font-medium text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
              />
              {trainInput && (
                <button
                  type="button"
                  onClick={() => {
                    setTrainInput('');
                    setSuggestions([]);
                    setShowSuggestions(false);
                  }}
                  aria-label="Clear train input"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {showSuggestions && suggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="Train search suggestions"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-64 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg"
              >
                {suggestions.map((item) => (
                  <li key={item.trainNumber}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      <span className="truncate font-medium text-[#0F172A]">{item.trainName}</span>
                      <span className="shrink-0 font-mono text-xs font-medium text-[#526071] tabular-nums">
                        {item.trainNumber}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searchingTrains && (
              <p className="absolute right-0 -top-0.5 text-[11px] text-[#64748B]">Searching…</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="start-date-input"
              className="block text-xs font-semibold text-[#334155]"
            >
              Origin start date
            </label>
            <div className="relative">
              <Calendar
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="start-date-input"
                type="date"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="h-11 w-full rounded-lg border border-[#CBD5E1] bg-white pl-10 pr-3 font-mono text-sm text-[#0F172A] tabular-nums transition-colors focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="h-11 rounded-lg bg-[#1F8A3D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#197332] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1560BD]"
          >
            {loading ? 'Checking…' : 'Track Train'}
          </button>
        </form>

        <div className="mt-4 flex flex-col gap-3 border-t border-[#F1F5F9] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-[#64748B]">Quick date:</span>
            {dateChoices.map((choice) => {
              const active = dateInput === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  onClick={() => setDateInput(choice.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]'
                  }`}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
            <span>Popular:</span>
            {POPULAR_TRAINS.map((preset) => (
              <button
                key={preset.trainNumber}
                type="button"
                onClick={() => handleQuickPreset(preset)}
                className="font-medium text-[#334155] underline decoration-[#CBD5E1] underline-offset-4 transition-colors hover:text-[#1560BD] hover:decoration-[#1560BD] cursor-pointer whitespace-nowrap"
              >
                <span className="font-mono tabular-nums">{preset.trainNumber}</span>{' '}
                {preset.trainName.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <ErrorBanner
          error={error}
          onRetry={
            activeQuery ? () => runLookup(activeQuery.trainNumber, activeQuery.date) : undefined
          }
        />
      )}

      {loading && (
        <div className="space-y-5" aria-busy="true" aria-label="Loading live train status">
          <div className="h-48 animate-pulse rounded-xl bg-[#E2E8F0]" />
          <div className="rounded-xl border border-[#E2E6EC] bg-white p-6 space-y-4">
            <div className="h-6 w-48 animate-pulse rounded bg-[#E2E8F0]" />
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-10 w-full animate-pulse rounded bg-[#F1F5F9]" />
            ))}
          </div>
        </div>
      )}

      {!loading && !data && !error && (
        <section className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
          <Train className="mx-auto h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-[#0F172A]">
            Ready to track a journey
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#526071]">
            Enter a train number or name above with its origin departure date, or pick a popular
            route below.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            {POPULAR_TRAINS.map((preset) => (
              <button
                key={preset.trainNumber}
                type="button"
                onClick={() => handleQuickPreset(preset)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:border-[#1560BD] hover:text-[#1560BD] cursor-pointer whitespace-nowrap"
              >
                <span className="font-mono text-xs text-[#526071] tabular-nums mr-1.5">
                  {preset.trainNumber}
                </span>
                {preset.trainName}
              </button>
            ))}
          </div>
        </section>
      )}

      {!loading && data && activeQuery && (
        <div className="space-y-6">
          {/* Departure Board Hero */}
          <section className="rounded-lg bg-[#1560BD] p-5 text-white shadow-sm sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#DBEAFE]">
                  <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                    {activeQuery.trainNumber}
                  </span>
                  {data.train_type && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{data.train_type}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    Started {data.start_date || formatReadableIsoDate(activeQuery.date)}
                  </span>
                </div>

                <h2
                  className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {data.train_name || `Train ${activeQuery.trainNumber}`}
                </h2>

                {(data.source_station || data.destination_station) && (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-[#EFF6FF]">
                    <span>
                      <strong className="font-mono font-semibold text-white">
                        {data.source_station}
                      </strong>{' '}
                      {stationMap[data.source_station?.toUpperCase() || ''] &&
                        `(${stationMap[data.source_station?.toUpperCase() || '']})`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#BFDBFE]" aria-hidden="true" />
                    <span>
                      <strong className="font-mono font-semibold text-white">
                        {data.destination_station}
                      </strong>{' '}
                      {stationMap[data.destination_station?.toUpperCase() || ''] &&
                        `(${stationMap[data.destination_station?.toUpperCase() || '']})`}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onViewRouteMap(activeQuery.trainNumber, activeQuery.date)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1F8A3D] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#197332] cursor-pointer whitespace-nowrap"
                >
                  <Map className="h-3.5 w-3.5" aria-hidden="true" />
                  Live Map
                </button>
                <button
                  type="button"
                  onClick={() => onViewSchedule(activeQuery.trainNumber)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/25 cursor-pointer whitespace-nowrap"
                >
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  Schedule
                </button>
                <button
                  type="button"
                  onClick={() => runLookup(activeQuery.trainNumber, activeQuery.date)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/25 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onToggleSave({
                      trainNumber: activeQuery.trainNumber,
                      trainName: data.train_name || `Train ${activeQuery.trainNumber}`,
                      date: activeQuery.date,
                      source: data.source_station,
                      destination: data.destination_station,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isSaved
                      ? 'border-white bg-white text-[#1560BD] hover:bg-[#F1F5F9]'
                      : 'border-white/25 bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <Bookmark
                    className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                  {isSaved ? 'Saved' : 'Save'}
                </button>
              </div>
            </div>

            <div className="mt-5 grid gap-4 border-t border-white/20 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs text-[#DBEAFE]">Status</p>
                <p
                  className={`mt-1 text-base font-semibold ${
                    runningInfo.tone === 'cancelled'
                      ? 'text-[#FEE2E2]'
                      : runningInfo.tone === 'active'
                        ? 'text-[#BBF7D0]'
                        : 'text-white'
                  }`}
                >
                  {runningInfo.label}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#DBEAFE]">Current station</p>
                <p className="mt-1 text-base font-semibold text-white">
                  {data.curStn ? (
                    <>
                      <span className="font-mono">{data.curStn}</span>{' '}
                      {stationMap[data.curStn.toUpperCase()] && (
                        <span className="text-sm font-normal text-[#EFF6FF]">
                          · {stationMap[data.curStn.toUpperCase()]}
                        </span>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </p>
                {data.curStn && runningInfo.tone === 'active' && (
                  <p className="mt-0.5 text-xs text-[#DBEAFE]">
                    {data.departedCurStn ? 'Departed station' : 'At / approaching station'}
                  </p>
                )}
              </div>

              <div>
                <p className="text-xs text-[#DBEAFE]">Schedule variance</p>
                <p
                  className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                    delayInfo.tone === 'ontime' || delayInfo.tone === 'early'
                      ? 'text-[#BBF7D0]'
                      : delayInfo.tone === 'minor'
                        ? 'text-[#FEF08A]'
                        : delayInfo.tone === 'major'
                          ? 'text-[#FECACA]'
                          : 'text-white'
                  }`}
                >
                  {delayInfo.text}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#DBEAFE]">Last updated</p>
                <p className="mt-1 font-mono text-sm font-medium text-white tabular-nums">
                  {data.lastUpdated || 'Just now'}
                </p>
              </div>
            </div>

            {progressStats.totalKm > 0 && (
              <div className="mt-5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#DBEAFE]">
                  <span>
                    Journey progress:{' '}
                    <strong className="font-mono text-white tabular-nums">
                      {progressStats.coveredKm.toLocaleString('en-IN')} km
                    </strong>{' '}
                    of{' '}
                    <span className="font-mono tabular-nums">
                      {progressStats.totalKm.toLocaleString('en-IN')} km
                    </span>
                  </span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {progressStats.percent}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full origin-left rounded-full bg-[#4ADE80] transition-transform duration-300"
                    style={{ width: `${progressStats.percent}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* 90-day Punctuality & Delay History */}
          {punctuality?.at_destination && (
            <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#F1F5F9]">
                <h3 className="text-base font-semibold text-[#0F172A]">
                  Delay & Punctuality History
                </h3>
                <span className="text-xs text-[#64748B] tabular-nums">
                  Last {punctuality.days || 90} days · {punctuality.at_destination.runs || punctuality.runs || 0} runs
                </span>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-xs text-[#64748B]">On-time at destination</p>
                  <p
                    className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                      (punctuality.at_destination.on_time_pct ?? 0) >= 70
                        ? 'text-[#15803D]'
                        : (punctuality.at_destination.on_time_pct ?? 0) >= 40
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]'
                    }`}
                  >
                    {punctuality.at_destination.on_time_pct !== undefined
                      ? `${punctuality.at_destination.on_time_pct.toFixed(1)}%`
                      : '—'}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#64748B]">Average delay</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-[#0F172A] tabular-nums">
                    {punctuality.at_destination.mean_min !== undefined
                      ? formatDelayLabel(punctuality.at_destination.mean_min).text
                      : '—'}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#64748B]">Median delay</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-[#0F172A] tabular-nums">
                    {punctuality.at_destination.median_min !== undefined
                      ? formatDelayLabel(punctuality.at_destination.median_min).text
                      : '—'}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#64748B]">Worst recorded</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-[#B91C1C] tabular-nums">
                    {punctuality.at_destination.worst_min !== undefined &&
                    punctuality.at_destination.worst_min > 0
                      ? formatMinutes(punctuality.at_destination.worst_min)
                      : 'On time'}
                  </p>
                </div>
              </div>

              {punctuality.last_arrivals_min && punctuality.last_arrivals_min.length > 0 && (
                <div className="mt-5 border-t border-[#F1F5F9] pt-4">
                  <p className="mb-2 text-xs text-[#64748B]">Recent destination arrival delays</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {punctuality.last_arrivals_min.slice(0, 10).map((mins, idx) => {
                      const info = formatDelayLabel(mins);
                      return (
                        <span
                          key={idx}
                          className={`rounded-md px-2 py-1 font-mono text-xs font-medium tabular-nums ${
                            info.tone === 'ontime' || info.tone === 'early'
                              ? 'bg-[#F0FDF4] text-[#15803D]'
                              : info.tone === 'minor'
                                ? 'bg-[#FFFBEB] text-[#B45309]'
                                : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {mins <= 0 ? (mins === 0 ? '0m' : `${mins}m`) : `+${formatMinutes(mins)}`}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {(cancelledNotice || rescheduledNotice) && (
            <div
              role="alert"
              className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-sm text-[#78350F]"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                <div className="space-y-1">
                  {cancelledNotice && (
                    <p>
                      <strong>Cancellation notice:</strong> {cancelledNotice}
                    </p>
                  )}
                  {rescheduledNotice && (
                    <p>
                      <strong>Reschedule notice:</strong> {rescheduledNotice}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Route Timeline & Timetable */}
          <section className="rounded-xl border border-[#E2E6EC] bg-white">
            <div className="flex flex-col gap-3 border-b border-[#E2E6EC] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-1">
                  {(
                    [
                      { id: 'all', label: 'All Stops' },
                      { id: 'upcoming', label: 'Upcoming' },
                      { id: 'passed', label: 'Passed' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStopFilter(tab.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        stopFilter === tab.id
                          ? 'bg-white text-[#0F172A] shadow-sm'
                          : 'text-[#526071] hover:text-[#0F172A]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {currentStationIndex >= 0 && (
                  <button
                    type="button"
                    onClick={scrollToCurrentStop}
                    className="text-xs font-medium text-[#1560BD] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    Jump to {data.curStn}
                  </button>
                )}

                {passingCount > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#526071] cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showPassing}
                      onChange={(e) => setShowPassing(e.target.checked)}
                      className="rounded border-[#CBD5E1] text-[#1560BD] focus:ring-[#1560BD]"
                    />
                    Show passing ({passingCount})
                  </label>
                )}
              </div>

              <div className="relative w-full sm:w-60">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={stationQuery}
                  onChange={(e) => setStationQuery(e.target.value)}
                  placeholder="Filter station…"
                  aria-label="Filter stops by station name or code"
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-xs font-semibold text-[#526071]">
                    <th className="py-3 pl-5 pr-3 sm:pl-6">Station</th>
                    <th className="px-3 py-3 text-right">Dist.</th>
                    <th className="px-3 py-3 text-center">PF</th>
                    <th className="px-3 py-3">Arrival (Sch / Act)</th>
                    <th className="px-3 py-3">Departure (Sch / Act)</th>
                    <th className="py-3 pl-3 pr-5 text-right sm:pr-6">Delay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredStops.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-sm text-[#64748B]">
                        No stops match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStops.map(({ stop, idx }) => {
                      const isCurrent =
                        data.curStn &&
                        stop.station_code?.toUpperCase() === data.curStn.toUpperCase();
                      const isPassed =
                        Boolean(stop.departed) ||
                        (currentStationIndex >= 0 && idx < currentStationIndex);
                      const isPassingOnly = stop.stops === false;
                      const stopDelay = formatDelayLabel(
                        stop.delay_in_arrival ?? stop.delay_in_departure
                      );
                      const pfHint = stop.platform_info?.[0]?.percentage;
                      const isFirst = idx === 0;
                      const isLast = idx === scheduleRows.length - 1;

                      return (
                        <tr
                          key={`${stop.station_code}-${stop.sno ?? idx}`}
                          ref={isCurrent ? currentRowRef : undefined}
                          className={`transition-colors ${
                            isCurrent
                              ? 'bg-[#EFF6FF]'
                              : isPassed
                                ? 'bg-white text-[#526071] hover:bg-[#F8FAFC]'
                                : 'bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <td className="py-3 pl-5 pr-3 sm:pl-6">
                            <div className="flex items-center gap-3">
                              <div className="relative flex h-8 w-4 shrink-0 items-center justify-center">
                                {!isFirst && (
                                  <span
                                    aria-hidden="true"
                                    className={`absolute top-0 bottom-1/2 w-[2px] ${
                                      isPassed || isCurrent ? 'bg-[#1560BD]' : 'bg-[#CBD5E1]'
                                    }`}
                                  />
                                )}
                                {!isLast && (
                                  <span
                                    aria-hidden="true"
                                    className={`absolute top-1/2 bottom-0 w-[2px] ${
                                      isPassed && !isCurrent ? 'bg-[#1560BD]' : 'bg-[#CBD5E1]'
                                    }`}
                                  />
                                )}
                                <span
                                  aria-hidden="true"
                                  className={`relative z-10 rounded-full ${
                                    isCurrent
                                      ? 'h-3.5 w-3.5 border-[3px] border-[#1560BD] bg-white'
                                      : isPassed
                                        ? 'h-2.5 w-2.5 bg-[#1560BD]'
                                        : isPassingOnly
                                          ? 'h-1.5 w-1.5 bg-[#CBD5E1]'
                                          : 'h-2.5 w-2.5 border-2 border-[#94A3B8] bg-white'
                                  }`}
                                />
                              </div>

                              <div className="min-w-0">
                                <div className="flex flex-wrap items-baseline gap-x-2">
                                  <span
                                    className={`font-medium truncate ${
                                      isCurrent ? 'font-semibold text-[#0F172A]' : ''
                                    }`}
                                  >
                                    {getStationLabel(stop.station_code, stop.station_name)}
                                  </span>
                                  <span className="font-mono text-xs text-[#64748B]">
                                    {stop.station_code}
                                  </span>
                                  {isCurrent && (
                                    <span className="text-xs font-semibold text-[#1560BD]">
                                      · Current
                                    </span>
                                  )}
                                  {isPassingOnly && (
                                    <span className="text-xs text-[#94A3B8]">· Non-stop</span>
                                  )}
                                </div>
                                {stop.actual_arrival_date && (
                                  <p className="text-[11px] text-[#64748B]">
                                    {stop.actual_arrival_date}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-3 text-right font-mono text-xs text-[#526071] tabular-nums whitespace-nowrap">
                            {stop.distance !== undefined ? `${Math.round(stop.distance)} km` : '—'}
                          </td>

                          <td className="px-3 py-3 text-center font-mono text-xs tabular-nums whitespace-nowrap">
                            {stop.platform ? (
                              <span className="font-medium text-[#0F172A]">
                                {stop.platform}
                                {pfHint && (
                                  <span className="block text-[10px] font-normal text-[#64748B]">
                                    {pfHint}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-[#94A3B8]">—</span>
                            )}
                          </td>

                          <td className="px-3 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                            {isFirst ? (
                              <span className="text-[#64748B]">Origin</span>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="text-[#64748B]">
                                  {stop.sch_arrival_time || '—'}
                                </div>
                                <div
                                  className={`font-medium ${
                                    stopDelay.tone === 'major'
                                      ? 'text-[#B91C1C]'
                                      : stopDelay.tone === 'minor'
                                        ? 'text-[#B45309]'
                                        : 'text-[#0F172A]'
                                  }`}
                                >
                                  {stop.actual_arrival_time || '—'}
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                            {isLast ? (
                              <span className="text-[#64748B]">Destination</span>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="text-[#64748B]">
                                  {stop.sch_departure_time || '—'}
                                </div>
                                <div className="font-medium text-[#0F172A]">
                                  {stop.actual_departure_time || '—'}
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="py-3 pl-3 pr-5 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap sm:pr-6">
                            <span
                              className={
                                stopDelay.tone === 'ontime' || stopDelay.tone === 'early'
                                  ? 'text-[#15803D]'
                                  : stopDelay.tone === 'minor'
                                    ? 'text-[#B45309]'
                                    : stopDelay.tone === 'major'
                                      ? 'text-[#B91C1C]'
                                      : 'text-[#64748B]'
                              }
                            >
                              {stopDelay.text}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
