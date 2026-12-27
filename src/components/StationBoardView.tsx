import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Building2, RefreshCw, Search, X } from 'lucide-react';
import {
  POPULAR_STATIONS,
  fetchStationBoard,
  formatDelayLabel,
  formatIsoTimeIst,
  getTodayIstIsoDate,
  searchStations,
} from '../lib/lokoApi';
import { LokoApiError, StationBoardResponse, StationSuggestion } from '../types/railway';
import { ErrorBanner } from './ErrorBanner';

interface StationBoardViewProps {
  initialStationCode?: string;
  initialAutoFetchKey?: number;
  onTrackLiveTrain: (trainNumber: string, dateIso: string) => void;
}

type ShowFilter = 'all' | 'arr' | 'dep';

export function StationBoardView({
  initialStationCode,
  initialAutoFetchKey = 0,
  onTrackLiveTrain,
}: StationBoardViewProps) {
  const [query, setQuery] = useState(initialStationCode || 'NDLS');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [hours, setHours] = useState<number>(4);
  const [showFilter, setShowFilter] = useState<ShowFilter>('all');
  const [trainFilter, setTrainFilter] = useState('');

  const [data, setData] = useState<StationBoardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LokoApiError | null>(null);

  const [suggestions, setSuggestions] = useState<StationSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchingStations, setSearchingStations] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const skipSuggestRef = useRef(false);

  const loadBoard = async (code: string, winHours = hours, filter = showFilter) => {
    const cleanCode = code.trim().toUpperCase();
    setError(null);
    setShowSuggestions(false);
    setLoading(true);
    setSelectedCode(cleanCode);

    try {
      const res = await fetchStationBoard(cleanCode, { hours: winHours, show: filter });
      setData(res);
      setTrainFilter('');
    } catch (err) {
      setData(null);
      setError(
        err instanceof LokoApiError
          ? err
          : new LokoApiError('Unable to load station board right now.', 'API')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialAutoFetchKey > 0 && initialStationCode) {
      skipSuggestRef.current = true;
      setQuery(initialStationCode.toUpperCase());
      loadBoard(initialStationCode);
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
    const q = query.trim();
    if (q.length < 2 || q.toUpperCase() === selectedCode) {
      setSuggestions([]);
      setSearchingStations(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingStations(true);
      try {
        const res = await searchStations(q);
        setSuggestions(res);
        setShowSuggestions(res.length > 0);
      } catch {
        setSuggestions([]);
      } finally {
        setSearchingStations(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query, selectedCode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;

    // If user typed a station name (not a short code), pick top suggestion cleanly
    if (raw.length > 5 || /\s/.test(raw)) {
      if (suggestions.length > 0) {
        handleSelectSuggestion(suggestions[0]);
        return;
      }
      try {
        const matched = await searchStations(raw);
        if (matched.length > 0) {
          handleSelectSuggestion(matched[0]);
          return;
        }
      } catch {
        // Fall through to direct code lookup
      }
    }

    loadBoard(raw);
  };

  const handleSelectSuggestion = (item: StationSuggestion) => {
    skipSuggestRef.current = true;
    setQuery(item.code);
    setShowSuggestions(false);
    setSuggestions([]);
    loadBoard(item.code);
  };

  const handleFilterChange = (nextShow: ShowFilter) => {
    setShowFilter(nextShow);
    if (selectedCode) {
      loadBoard(selectedCode, hours, nextShow);
    }
  };

  const handleHoursChange = (nextHours: number) => {
    setHours(nextHours);
    if (selectedCode) {
      loadBoard(selectedCode, nextHours, showFilter);
    }
  };

  const filteredTrains = useMemo(() => {
    const list = data?.trains || [];
    const q = trainFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.train_no?.toLowerCase().includes(q) ||
        t.train_name?.toLowerCase().includes(q) ||
        t.from?.toLowerCase().includes(q) ||
        t.to?.toLowerCase().includes(q) ||
        t.from_name?.toLowerCase().includes(q) ||
        t.to_name?.toLowerCase().includes(q)
    );
  }, [data?.trains, trainFilter]);

  return (
    <div className="space-y-8">
      {/* Intro */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h1
            className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-bold tracking-tight text-[#0F172A] leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Station Arrivals & Departures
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
          Search any railway station by code or name to check upcoming arrivals, departures,
          platform numbers, and live delays.
        </p>
      </section>

      {/* Search Card */}
      <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div ref={boxRef} className="relative flex-1 space-y-1.5">
            <label htmlFor="station-input" className="block text-xs font-semibold text-[#334155]">
              Station name or code
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="station-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => {
                  if (suggestions.length > 0) setShowSuggestions(true);
                }}
                placeholder="e.g. NDLS, Howrah, Mumbai"
                autoComplete="off"
                className="h-11 w-full rounded-lg border border-[#CBD5E1] bg-white pl-10 pr-9 text-sm font-medium text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSuggestions([]);
                    setShowSuggestions(false);
                  }}
                  aria-label="Clear station input"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {showSuggestions && suggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="Station search suggestions"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-64 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg"
              >
                {suggestions.map((item) => (
                  <li key={item.code}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      <span className="truncate font-medium text-[#0F172A]">{item.name}</span>
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#526071]">
                        {item.code}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searchingStations && (
              <p className="absolute right-0 -top-0.5 text-[11px] text-[#64748B]">Searching…</p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="h-11 rounded-lg bg-[#1F8A3D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#197332] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? 'Loading…' : 'View Board'}
          </button>
        </form>

        {/* Window & Popular Stations */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#F1F5F9] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-[#64748B]">Window:</span>
            {[2, 4, 8].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => handleHoursChange(h)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  hours === h
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]'
                }`}
              >
                Next {h}h
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
            <span>Major stations:</span>
            {POPULAR_STATIONS.map((s) => (
              <button
                key={s.code}
                type="button"
                onClick={() => handleSelectSuggestion(s)}
                className="font-mono font-semibold text-[#334155] underline decoration-[#CBD5E1] underline-offset-4 transition-colors hover:text-[#1560BD] hover:decoration-[#1560BD] cursor-pointer whitespace-nowrap"
              >
                {s.code}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <ErrorBanner
          error={error}
          onRetry={selectedCode ? () => loadBoard(selectedCode) : undefined}
        />
      )}

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading station board">
          <div className="h-28 animate-pulse rounded-xl bg-[#E2E8F0]" />
          <div className="rounded-xl border border-[#E2E6EC] bg-white p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-[#F1F5F9]" />
            ))}
          </div>
        </div>
      )}

      {!loading && !data && !error && (
        <section className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
          <Building2 className="mx-auto h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-[#0F172A]">
            Check any live station board
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#526071]">
            Pick a major junction below or type a station name to see trains arriving and departing
            with live delay updates.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            {POPULAR_STATIONS.map((s) => (
              <button
                key={s.code}
                type="button"
                onClick={() => handleSelectSuggestion(s)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:border-[#1560BD] hover:text-[#1560BD] cursor-pointer whitespace-nowrap"
              >
                <span className="mr-1.5 font-mono text-xs font-semibold text-[#526071]">
                  {s.code}
                </span>
                {s.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {!loading && data && selectedCode && (
        <div className="space-y-6">
          {/* Station Header */}
          <section className="rounded-lg bg-[#1560BD] p-5 text-white shadow-sm sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#DBEAFE]">
                  <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-sm font-semibold text-white">
                    {data.station?.code || selectedCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatIsoTimeIst(data.from)} – {formatIsoTimeIst(data.to)} IST
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {data.trains?.length ?? 0} trains listed
                  </span>
                </div>
                <h2
                  className="text-2xl font-bold tracking-tight text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {data.station?.name || selectedCode}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => loadBoard(selectedCode, hours, showFilter)}
                className="inline-flex items-center gap-1.5 self-start rounded-md border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/25 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh Board
              </button>
            </div>
          </section>

          {/* Board Table */}
          <section className="rounded-xl border border-[#E2E6EC] bg-white overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-[#E2E6EC] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex items-center gap-1 rounded-lg bg-[#F1F5F9] p-1 self-start">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'arr', label: 'Arrivals' },
                    { id: 'dep', label: 'Departures' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleFilterChange(item.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      showFilter === item.id
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#526071] hover:text-[#0F172A]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={trainFilter}
                  onChange={(e) => setTrainFilter(e.target.value)}
                  placeholder="Filter train number or name…"
                  aria-label="Filter trains on station board"
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-xs font-semibold text-[#526071]">
                    <th className="py-3 pl-5 pr-3 sm:pl-6">Train</th>
                    <th className="px-3 py-3">Arr</th>
                    <th className="px-3 py-3">Dep</th>
                    <th className="px-3 py-3 text-center">PF</th>
                    <th className="px-3 py-3">Delay / Status</th>
                    <th className="py-3 pl-3 pr-5 text-right sm:pr-6">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredTrains.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-sm text-[#64748B]">
                        No trains found in this time window.
                      </td>
                    </tr>
                  ) : (
                    filteredTrains.map((t, idx) => {
                      const delayVal = t.delay_min ?? t.typical_delay_min;
                      const delayInfo = formatDelayLabel(delayVal);
                      const isCancelled = t.status === 'cancelled' || t.notice === 'cancelled';
                      const isDiverted = t.notice === 'diverted';
                      return (
                        <tr
                          key={`${t.train_no}-${t.run_date ?? idx}-${idx}`}
                          className="hover:bg-[#F8FAFC] transition-colors"
                        >
                          <td className="py-3.5 pl-5 pr-3 sm:pl-6">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="font-mono text-xs font-semibold text-[#1560BD] tabular-nums">
                                {t.train_no}
                              </span>
                              <span className="font-medium text-[#0F172A]">
                                {t.train_name || 'Train'}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
                              {t.from && t.to && (
                                <span className="inline-flex items-center gap-1 font-mono">
                                  {t.from}
                                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                                  {t.to}
                                </span>
                              )}
                              {t.call && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="capitalize">{t.call}</span>
                                </>
                              )}
                              {isDiverted && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-[#B45309]">Diverted</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3.5 font-mono text-xs text-[#0F172A] tabular-nums whitespace-nowrap">
                            {t.arrives_at ? formatIsoTimeIst(t.arrives_at) : 'Origin'}
                          </td>
                          <td className="px-3 py-3.5 font-mono text-xs text-[#0F172A] tabular-nums whitespace-nowrap">
                            {t.departs_at ? formatIsoTimeIst(t.departs_at) : 'Ends'}
                          </td>
                          <td className="px-3 py-3.5 text-center font-mono text-xs font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                            {t.platform ? t.platform.replace(/;/g, ' / ') : '—'}
                          </td>
                          <td className="px-3 py-3.5 font-mono text-xs tabular-nums whitespace-nowrap">
                            {isCancelled ? (
                              <span className="font-semibold text-[#B91C1C]">Cancelled</span>
                            ) : (
                              <div>
                                <span
                                  className={`font-medium ${
                                    delayInfo.tone === 'ontime' || delayInfo.tone === 'early'
                                      ? 'text-[#15803D]'
                                      : delayInfo.tone === 'minor'
                                        ? 'text-[#B45309]'
                                        : delayInfo.tone === 'major'
                                          ? 'text-[#B91C1C]'
                                          : 'text-[#64748B]'
                                  }`}
                                >
                                  {t.delay_min !== undefined
                                    ? delayInfo.text
                                    : t.typical_delay_min !== undefined
                                      ? `Avg ${delayInfo.text}`
                                      : t.status || 'Scheduled'}
                                </span>
                                {t.status && t.status !== 'cancelled' && (
                                  <p className="font-sans text-[11px] capitalize text-[#64748B]">
                                    {t.status}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right sm:pr-6 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                onTrackLiveTrain(t.train_no, t.run_date || getTodayIstIsoDate())
                              }
                              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:border-[#1560BD] hover:text-[#1560BD] cursor-pointer"
                            >
                              Live Status
                            </button>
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
