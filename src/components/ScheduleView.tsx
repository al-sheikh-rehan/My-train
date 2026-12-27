import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Map, Search, Train, X } from 'lucide-react';
import {
  POPULAR_TRAINS,
  fetchTrainSchedule,
  formatRunningDays,
  getTodayIstIsoDate,
  isValidTrainNumber,
  searchTrains,
} from '../lib/lokoApi';
import { LokoApiError, TrainScheduleResponse, TrainSearchSuggestion } from '../types/railway';
import { ErrorBanner } from './ErrorBanner';

interface ScheduleViewProps {
  initialTrainNumber: string;
  initialAutoFetchKey: number;
  onTrackLiveTrain: (trainNumber: string, dateIso: string) => void;
  onViewRouteMap: (trainNumber: string) => void;
}

export function ScheduleView({
  initialTrainNumber,
  initialAutoFetchKey,
  onTrackLiveTrain,
  onViewRouteMap,
}: ScheduleViewProps) {
  const [input, setInput] = useState(initialTrainNumber || '12841');
  const [activeTrain, setActiveTrain] = useState<string | null>(null);
  const [data, setData] = useState<TrainScheduleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LokoApiError | null>(null);

  const [suggestions, setSuggestions] = useState<TrainSearchSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingTrains, setSearchingTrains] = useState(false);

  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all');
  const [stationFilter, setStationFilter] = useState('');

  const boxRef = useRef<HTMLDivElement>(null);
  const skipSuggestRef = useRef(false);

  const loadSchedule = async (trainNo: string) => {
    const clean = trainNo.trim();
    setError(null);
    setShowSuggestions(false);
    setLoading(true);
    setActiveTrain(clean);

    try {
      const res = await fetchTrainSchedule(clean);
      setData(res);
      setSelectedDay('all');
      setStationFilter('');
    } catch (err) {
      setData(null);
      setError(
        err instanceof LokoApiError
          ? err
          : new LokoApiError('Unable to load timetable right now.', 'API')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialAutoFetchKey > 0 && initialTrainNumber) {
      skipSuggestRef.current = true;
      setInput(initialTrainNumber);
      loadSchedule(initialTrainNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAutoFetchKey]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (skipSuggestRef.current) {
      skipSuggestRef.current = false;
      return;
    }
    const q = input.trim();
    if (q.length < 2 || (isValidTrainNumber(q) && q === activeTrain)) {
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
  }, [input, activeTrain]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = input.trim();
    const numMatch = raw.match(/^(\d{4,5})/);
    if (numMatch) {
      loadSchedule(numMatch[1]);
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
        // Fall through
      }
    }
    loadSchedule(raw);
  };

  const handleSelectSuggestion = (item: TrainSearchSuggestion) => {
    skipSuggestRef.current = true;
    setInput(item.trainNumber);
    setShowSuggestions(false);
    setSuggestions([]);
    loadSchedule(item.trainNumber);
  };

  const stops = useMemo(() => {
    return (data?.stations || []).filter((s) => s.is_stop !== false);
  }, [data?.stations]);

  const daysList = useMemo(() => {
    const set = new Set<number>();
    for (const s of stops) {
      if (s.day && Number.isFinite(s.day)) set.add(s.day);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [stops]);

  const totalDistance = useMemo(() => {
    if (stops.length === 0) return 0;
    return Math.round(stops[stops.length - 1]?.distance_km || 0);
  }, [stops]);

  const filteredStops = useMemo(() => {
    const q = stationFilter.trim().toLowerCase();
    return stops.filter((s) => {
      if (selectedDay !== 'all' && s.day !== selectedDay) return false;
      if (q) {
        return (
          s.code.toLowerCase().includes(q) ||
          (s.name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [stops, selectedDay, stationFilter]);

  const runningDays = formatRunningDays(data?.running_days);

  return (
    <div className="space-y-8">
      {/* Intro */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h1
            className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-bold tracking-tight text-[#0F172A] leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Train Schedule & Route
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
          View the complete timetable, halts, distances, platforms, and weekly running days for any
          Indian Railways train.
        </p>
      </section>

      {/* Search Card */}
      <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div ref={boxRef} className="relative flex-1 space-y-1.5">
            <label htmlFor="schedule-input" className="block text-xs font-semibold text-[#334155]">
              Train number or name
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="schedule-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onFocus={() => {
                  if (suggestions.length > 0) setShowSuggestions(true);
                }}
                placeholder="e.g. 12841 or Rajdhani"
                autoComplete="off"
                className="h-11 w-full rounded-lg border border-[#CBD5E1] bg-white pl-10 pr-9 text-sm font-medium text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
              />
              {input && (
                <button
                  type="button"
                  onClick={() => {
                    setInput('');
                    setSuggestions([]);
                    setShowSuggestions(false);
                  }}
                  aria-label="Clear train schedule input"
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
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#526071] tabular-nums">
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

          <button
            type="submit"
            disabled={loading}
            className="h-11 rounded-lg bg-[#1F8A3D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#197332] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? 'Loading…' : 'Get Timetable'}
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#F1F5F9] pt-4 text-xs text-[#64748B]">
          <span>Popular:</span>
          {POPULAR_TRAINS.map((preset) => (
            <button
              key={preset.trainNumber}
              type="button"
              onClick={() => handleSelectSuggestion(preset)}
              className="font-medium text-[#334155] underline decoration-[#CBD5E1] underline-offset-4 transition-colors hover:text-[#1560BD] hover:decoration-[#1560BD] cursor-pointer whitespace-nowrap"
            >
              <span className="font-mono tabular-nums">{preset.trainNumber}</span>{' '}
              {preset.trainName.split(' ')[0]}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <ErrorBanner
          error={error}
          onRetry={activeTrain ? () => loadSchedule(activeTrain) : undefined}
        />
      )}

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading train schedule">
          <div className="h-36 animate-pulse rounded-xl bg-[#E2E8F0]" />
          <div className="rounded-xl border border-[#E2E6EC] bg-white p-6 space-y-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-[#F1F5F9]" />
            ))}
          </div>
        </div>
      )}

      {!loading && !data && !error && (
        <section className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-[#0F172A]">
            Look up any train timetable
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#526071]">
            Search by train number or name to see every scheduled stop, arrival/departure time,
            halt length, and weekly running days.
          </p>
        </section>
      )}

      {!loading && data && activeTrain && (
        <div className="space-y-6">
          {/* Header Summary */}
          <section className="rounded-lg bg-[#1560BD] p-5 text-white shadow-sm sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#DBEAFE]">
                  <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-sm font-semibold text-white tabular-nums">
                    {data.train_number || activeTrain}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{stops.length} halts</span>
                  {totalDistance > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {totalDistance.toLocaleString('en-IN')} km
                      </span>
                    </>
                  )}
                </div>

                <h2
                  className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {data.train_name || `Train ${activeTrain}`}
                </h2>

                {data.from_stn && data.to_stn && (
                  <p className="flex items-center gap-2 text-sm text-[#EFF6FF]">
                    <span className="font-mono font-semibold text-white">{data.from_stn}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#BFDBFE]" aria-hidden="true" />
                    <span className="font-mono font-semibold text-white">{data.to_stn}</span>
                  </p>
                )}

                {runningDays.length > 0 && (() => {
                  const activeDays = runningDays.filter((d) => d.active).map((d) => d.day);
                  const inactiveDays = runningDays.filter((d) => !d.active).map((d) => d.day);
                  const isDaily = inactiveDays.length === 0;
                  return (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs text-[#DBEAFE]">
                          {isDaily ? 'Runs Daily:' : 'Schedule:'}
                        </span>
                        {runningDays.map((d) => (
                          <span
                            key={d.day}
                            title={d.active ? `Runs on ${d.day}` : `Does not run on ${d.day}`}
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                              d.active
                                ? 'bg-white text-[#1560BD] font-semibold'
                                : 'bg-white/15 text-white/55 line-through'
                            }`}
                          >
                            {d.day}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-[#EFF6FF]">
                        {isDaily ? (
                          'Runs all 7 days of the week.'
                        ) : (
                          <>
                            <span className="text-[#BBF7D0] font-medium">Runs:</span>{' '}
                            {activeDays.join(', ')}
                            <span className="mx-2 text-white/40">·</span>
                            <span className="text-[#FECACA] font-medium">Off:</span>{' '}
                            {inactiveDays.join(', ')}
                          </>
                        )}
                      </p>
                    </div>
                  );
                })()}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onTrackLiveTrain(activeTrain, getTodayIstIsoDate())}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1F8A3D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#197332] cursor-pointer whitespace-nowrap"
                >
                  <Train className="h-3.5 w-3.5" aria-hidden="true" />
                  Track Live
                </button>
                <button
                  type="button"
                  onClick={() => onViewRouteMap(activeTrain)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/15 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/25 cursor-pointer whitespace-nowrap"
                >
                  <Map className="h-3.5 w-3.5" aria-hidden="true" />
                  View on Map
                </button>
              </div>
            </div>
          </section>

          {/* Timetable Table */}
          <section className="rounded-xl border border-[#E2E6EC] bg-white overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-[#E2E6EC] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F1F5F9] p-1 self-start">
                <button
                  type="button"
                  onClick={() => setSelectedDay('all')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    selectedDay === 'all'
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-[#526071] hover:text-[#0F172A]'
                  }`}
                >
                  All Days
                </button>
                {daysList.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      selectedDay === day
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#526071] hover:text-[#0F172A]'
                    }`}
                  >
                    Day {day}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-60">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={stationFilter}
                  onChange={(e) => setStationFilter(e.target.value)}
                  placeholder="Filter station…"
                  aria-label="Filter timetable by station"
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-xs font-semibold text-[#526071]">
                    <th className="py-3 pl-5 pr-2 text-right sm:pl-6">#</th>
                    <th className="px-3 py-3">Station</th>
                    <th className="px-3 py-3 text-center">Day</th>
                    <th className="px-3 py-3">Arrival</th>
                    <th className="px-3 py-3">Departure</th>
                    <th className="px-3 py-3 text-right">Halt</th>
                    <th className="px-3 py-3 text-center">PF</th>
                    <th className="py-3 pl-3 pr-5 text-right sm:pr-6">Dist.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredStops.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-sm text-[#64748B]">
                        No stops match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStops.map((s, idx) => (
                      <tr key={`${s.code}-${idx}`} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-3 pl-5 pr-2 text-right font-mono text-xs text-[#94A3B8] tabular-nums sm:pl-6">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-medium text-[#0F172A]">{s.name || s.code}</span>
                          <span className="ml-2 font-mono text-xs text-[#64748B]">{s.code}</span>
                        </td>
                        <td className="px-3 py-3 text-center font-mono text-xs text-[#526071] tabular-nums">
                          {s.day ?? 1}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[#0F172A] tabular-nums whitespace-nowrap">
                          {s.arr_time || 'Origin'}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[#0F172A] tabular-nums whitespace-nowrap">
                          {s.dep_time || 'Ends'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs text-[#526071] tabular-nums whitespace-nowrap">
                          {s.halt_min && s.halt_min > 0 ? `${s.halt_min}m` : '—'}
                        </td>
                        <td className="px-3 py-3 text-center font-mono text-xs text-[#0F172A] tabular-nums whitespace-nowrap">
                          {s.platform ? s.platform.replace(/;/g, ' / ') : '—'}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right font-mono text-xs text-[#526071] tabular-nums whitespace-nowrap sm:pr-6">
                          {s.distance_km !== undefined ? `${Math.round(s.distance_km)} km` : '—'}
                        </td>
                      </tr>
                    ))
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
