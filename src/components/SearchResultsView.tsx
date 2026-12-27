import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Map,
  Share2,
  Train,
} from 'lucide-react';
import {
  decodeDepartureDays,
  extractClassesFromRake,
  formatDurationDisplay,
  formatTime12h,
  getTodayIstIsoDate,
  getWeekdayIndexForIsoDate,
  offsetIsoDate,
  parseDurationMinutes,
  parseTimeMinutes,
} from '../lib/lokoApi';
import { RouteSearchResponse, RouteSearchTrain, StationSuggestion } from '../types/railway';

interface SearchResultsViewProps {
  routeResult: RouteSearchResponse;
  fromStation: StationSuggestion;
  toStation: StationSuggestion;
  onBack: () => void;
  onTrackLiveTrain: (trainNumber: string, dateIso: string) => void;
  onOpenSchedule: (trainNumber: string) => void;
  onViewRouteMap: (trainNumber: string, dateIso: string) => void;
  onOpenPnr: () => void;
}

type DateFilter = 'all' | 'today' | 'tomorrow' | '0' | '1' | '2' | '3' | '4' | '5' | '6';
type SortOption = 'departure' | 'arrival' | 'duration' | 'number';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SearchResultsView({
  routeResult,
  fromStation,
  toStation,
  onBack,
  onTrackLiveTrain,
  onOpenSchedule,
  onViewRouteMap,
  onOpenPnr,
}: SearchResultsViewProps) {
  const todayIst = useMemo(() => getTodayIstIsoDate(), []);
  const tomorrowIst = useMemo(() => offsetIsoDate(todayIst, 1), [todayIst]);
  const todayDayIdx = useMemo(() => getWeekdayIndexForIsoDate(todayIst), [todayIst]);
  const tomorrowDayIdx = (todayDayIdx + 1) % 7;

  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('departure');
  const [expandedTrainNo, setExpandedTrainNo] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const trains = useMemo<RouteSearchTrain[]>(() => routeResult.trains || [], [routeResult.trains]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    for (const t of trains) {
      for (const c of extractClassesFromRake(t.rake)) {
        set.add(c);
      }
    }
    const order = ['1A', '2A', '3A', '3E', 'EC', 'CC', 'SL', '2S', 'GEN'];
    return order.filter((c) => set.has(c));
  }, [trains]);

  const targetDayIndex = useMemo<number | null>(() => {
    if (dateFilter === 'all') return null;
    if (dateFilter === 'today') return todayDayIdx;
    if (dateFilter === 'tomorrow') return tomorrowDayIdx;
    return parseInt(dateFilter, 10);
  }, [dateFilter, todayDayIdx, tomorrowDayIdx]);

  const selectedDateIso = useMemo(() => {
    if (dateFilter === 'tomorrow') return tomorrowIst;
    return routeResult.date || todayIst;
  }, [dateFilter, tomorrowIst, routeResult.date, todayIst]);

  const processedTrains = useMemo(() => {
    const enriched = trains.map((train) => {
      const daysInfo = decodeDepartureDays(train.departure_days);
      const classes = extractClassesFromRake(train.rake);

      let runsOnTarget = true;
      if (dateFilter === 'today') {
        runsOnTarget =
          train.runs_today !== undefined
            ? train.runs_today
            : daysInfo.hasData
              ? daysInfo.days[todayDayIdx]?.active ?? false
              : true;
      } else if (targetDayIndex !== null && daysInfo.hasData) {
        runsOnTarget = daysInfo.days[targetDayIndex]?.active ?? false;
      } else if (train.runs_today !== undefined) {
        runsOnTarget = train.runs_today;
      }

      const runsToday =
        train.runs_today !== undefined
          ? train.runs_today
          : daysInfo.hasData
            ? daysInfo.days[todayDayIdx]?.active ?? true
            : true;

      return {
        train,
        daysInfo,
        classes,
        runsOnTarget,
        runsToday,
      };
    });

    const filtered = enriched.filter((item) => {
      if (targetDayIndex !== null && !item.runsOnTarget) return false;
      if (classFilter === 'daily') return item.daysInfo.isDaily;
      if (classFilter !== 'all') return item.classes.includes(classFilter);
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'departure') {
        return parseTimeMinutes(a.train.dep_time) - parseTimeMinutes(b.train.dep_time);
      }
      if (sortBy === 'arrival') {
        return parseTimeMinutes(a.train.arr_time) - parseTimeMinutes(b.train.arr_time);
      }
      if (sortBy === 'duration') {
        return parseDurationMinutes(a.train.duration) - parseDurationMinutes(b.train.duration);
      }
      return a.train.number.localeCompare(b.train.number);
    });

    return filtered;
  }, [trains, dateFilter, classFilter, sortBy, targetDayIndex, todayDayIdx]);

  const handleShare = async () => {
    const summary = `${fromStation.code || routeResult.from} → ${toStation.code || routeResult.to}: ${processedTrains.length} trains on My train`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'My train Search Results', text: summary });
        return;
      }
      await navigator.clipboard.writeText(summary);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 1800);
    } catch {
      // Ignore canceled share
    }
  };

  const fromCode = routeResult.from || fromStation.code;
  const toCode = routeResult.to || toStation.code;
  const fromLabel = fromStation.name ? `${fromCode} - ${fromStation.name}` : fromCode;
  const toLabel = toStation.name ? `${toCode} - ${toStation.name}` : toCode;

  return (
    <div className="min-h-screen bg-[#E9EDF2] pb-24">
      {/* Classic Sticky Search Results Blue Header */}
      <header className="sticky top-0 z-40 bg-[#1560BD] text-white shadow-sm">
        <div className="mx-auto max-w-4xl">
          {/* Top Row: Back · Search results · Share */}
          <div className="flex h-14 items-center justify-between px-2 sm:px-4">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to search"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1
                  className="truncate text-lg font-semibold leading-tight text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Search results
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden text-xs font-medium text-[#DBEAFE] sm:inline tabular-nums">
                {processedTrains.length} trains
              </span>
              <button
                type="button"
                onClick={handleShare}
                aria-label="Share search results"
                title="Share search results"
                className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 cursor-pointer"
              >
                {copiedShare ? <Check className="h-5 w-5 text-[#BBF7D0]" /> : <Share2 className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* 3 Rounded Filter Dropdowns inside Blue Header (matching screenshot) */}
          <div className="grid grid-cols-3 gap-2 px-3 pb-3 sm:px-4">
            <label className="relative block">
              <span className="sr-only">Filter by day</span>
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as DateFilter)}
                className="h-9 w-full appearance-none rounded-full bg-[#0E4A94] pl-3.5 pr-7 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-white/40 cursor-pointer truncate sm:text-[13px]"
              >
                <option value="all">All Dates</option>
                <option value="today">Today ({DAY_SHORT[todayDayIdx]})</option>
                <option value="tomorrow">Tomorrow ({DAY_SHORT[tomorrowDayIdx]})</option>
                {DAY_NAMES.map((name, idx) => (
                  <option key={name} value={String(idx)}>
                    {name}
                  </option>
                ))}
              </select>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/90"
              >
                ▾
              </span>
            </label>

            <label className="relative block">
              <span className="sr-only">Filter by class or frequency</span>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="h-9 w-full appearance-none rounded-full bg-[#0E4A94] pl-3.5 pr-7 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-white/40 cursor-pointer truncate sm:text-[13px]"
              >
                <option value="all">All Classes</option>
                <option value="daily">Runs Daily</option>
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ))}
              </select>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/90"
              >
                ▾
              </span>
            </label>

            <label className="relative block">
              <span className="sr-only">Sort trains</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-9 w-full appearance-none rounded-full bg-[#0E4A94] pl-3.5 pr-7 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-white/40 cursor-pointer truncate sm:text-[13px]"
              >
                <option value="departure">Sort: Departure</option>
                <option value="arrival">Sort: Arrival</option>
                <option value="duration">Sort: Fastest</option>
                <option value="number">Sort: Number</option>
              </select>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/90"
              >
                ▾
              </span>
            </label>
          </div>
        </div>

        {/* Route Strip (From -> To) */}
        <div className="bg-[#1B6AD1] border-t border-white/10">
          <div className="mx-auto flex max-w-4xl items-center justify-center gap-3 px-4 py-2.5 text-center text-sm font-medium text-white sm:text-[15px]">
            <span className="truncate">{fromLabel}</span>
            <ArrowRight className="h-4 w-4 shrink-0 text-[#DBEAFE]" aria-hidden="true" />
            <span className="truncate">{toLabel}</span>
          </div>
        </div>
      </header>

      {/* Train List Container */}
      <main className="mx-auto max-w-4xl">
        {processedTrains.length === 0 ? (
          <div className="mx-3 mt-6 rounded-lg border border-[#DDE3EA] bg-white px-6 py-12 text-center shadow-sm sm:mx-4">
            <Train className="mx-auto h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-[#111827]">
              No trains match this filter
            </h2>
            <p className="mt-1 text-sm text-[#526071]">
              Try switching the day filter back to &ldquo;All Dates&rdquo; to see every train on
              this route.
            </p>
            <button
              type="button"
              onClick={() => {
                setDateFilter('all');
                setClassFilter('all');
              }}
              className="mt-4 rounded-md bg-[#1560BD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F4F9E] cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#D5DCE4] border-b border-[#D5DCE4] bg-white shadow-sm sm:mx-4 sm:mt-4 sm:rounded-lg sm:border sm:border-[#D5DCE4] overflow-hidden">
            {processedTrains.map(({ train, daysInfo, classes, runsToday }) => {
              const isInactive = !runsToday;
              const isExpanded = expandedTrainNo === train.number;
              const durationText = formatDurationDisplay(train.duration);
              const depFormatted = formatTime12h(train.dep_time);
              const arrFormatted = formatTime12h(train.arr_time);
              const pfFrom = train.from_stop?.platform && train.from_stop.platform !== '0'
                ? train.from_stop.platform.replace(/;/g, '/')
                : null;

              return (
                <article
                  key={train.number}
                  className={`transition-colors ${
                    isExpanded ? 'bg-[#F8FBFF]' : 'bg-white hover:bg-[#F7FAFE]'
                  }`}
                >
                  {/* Main Clickable Row (Matches Screenshot Layout) */}
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTrainNo((prev) => (prev === train.number ? null : train.number))
                    }
                    className="w-full px-4 py-3.5 text-left cursor-pointer sm:px-5 sm:py-4"
                  >
                    {/* Line 1: [Number] Dep — Duration — Arr */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 font-mono text-xs font-semibold text-white tabular-nums min-w-[54px] text-center sm:text-[13px] ${
                            isInactive ? 'bg-[#7E8690]' : 'bg-[#1560BD]'
                          }`}
                        >
                          {train.number}
                        </span>

                        <div
                          className={`flex flex-wrap items-center gap-1.5 font-mono text-[15px] tabular-nums sm:text-base ${
                            isInactive ? 'text-[#6B7280]' : 'text-[#111827]'
                          }`}
                        >
                          <span className="font-semibold">{depFormatted}</span>
                          {durationText && (
                            <>
                              <span className="text-[#9CA3AF]" aria-hidden="true">
                                —
                              </span>
                              <span className="font-sans text-xs font-medium text-[#526071] sm:text-[13px]">
                                {durationText}
                              </span>
                              <span className="text-[#9CA3AF]" aria-hidden="true">
                                —
                              </span>
                            </>
                          )}
                          <span className="font-semibold">{arrFormatted}</span>
                        </div>
                      </div>

                      {train.distance_km !== undefined && train.distance_km > 0 && (
                        <span className="hidden font-mono text-xs font-medium text-[#526071] tabular-nums sm:inline">
                          {Math.round(train.distance_km)} km
                        </span>
                      )}
                    </div>

                    {/* Line 2: Train Name  |  Runs Daily OR S M T W T F S */}
                    <div className="mt-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p
                          className={`text-[15px] leading-snug sm:text-base ${
                            isInactive
                              ? 'font-medium text-[#6B7280]'
                              : 'font-semibold text-[#111827]'
                          }`}
                        >
                          {train.name || train.off_name || `Train ${train.number}`}
                        </p>

                        {/* Status / Sub-meta line */}
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B]">
                          {isInactive && (
                            <span className="font-medium text-[#6B7280]">Not running today</span>
                          )}
                          {!isInactive && train.from_code && train.to_code && (
                            <span className="font-mono text-[#526071]">
                              {train.from_code} → {train.to_code}
                            </span>
                          )}
                          {pfFrom && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">PF {pfFrom}</span>
                            </>
                          )}
                          {classes.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px]">{classes.join(' ')}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Right side: Runs Daily or S M T W T F S */}
                      <div className="shrink-0 text-right">
                        {daysInfo.isDaily ? (
                          <span className="whitespace-nowrap text-[13px] font-semibold text-[#1560BD] sm:text-sm">
                            Runs Daily
                          </span>
                        ) : daysInfo.hasData ? (
                          <div
                            className="flex items-center gap-1.5 font-mono text-[13px] tracking-tight sm:text-sm"
                            aria-label={`Runs on ${daysInfo.runsOnNames.join(', ')}. Does not run on ${daysInfo.doesNotRunOnNames.join(', ')}.`}
                          >
                            {daysInfo.days.map((d) => (
                              <span
                                key={d.short}
                                title={d.active ? `Runs on ${d.full}` : `Does not run on ${d.full}`}
                                className={
                                  d.active
                                    ? 'font-bold text-[#1560BD] underline decoration-2 underline-offset-[3px]'
                                    : 'font-normal text-[#A1A8B3]'
                                }
                              >
                                {d.letter}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-[#64748B]">Check schedule</span>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Expanded Full Running-Days & Train Info Panel */}
                  {isExpanded && (
                    <div className="border-t border-[#E2E8F0] bg-[#F1F6FC] px-4 py-3.5 sm:px-5 space-y-3">
                      {daysInfo.hasData && (
                        <div className="space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1F8A3D]">Runs on:</span>
                            <span className="text-[#111827] font-medium">
                              {daysInfo.isDaily ? 'All 7 days (Daily)' : daysInfo.runsOnNames.join(', ')}
                            </span>
                          </div>
                          {!daysInfo.isDaily && daysInfo.doesNotRunOnNames.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[#B91C1C]">Does not run:</span>
                              <span className="text-[#526071]">
                                {daysInfo.doesNotRunOnNames.join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                        {train.from_name && train.to_name && (
                          <span>
                            Origin: <strong>{train.from_name}</strong> → Destination:{' '}
                            <strong>{train.to_name}</strong>
                          </span>
                        )}
                        {train.distance_km !== undefined && train.distance_km > 0 && (
                          <span className="font-mono tabular-nums">
                            Distance: {Math.round(train.distance_km)} km
                          </span>
                        )}
                        {train.return_number && (
                          <span className="font-mono tabular-nums">
                            Return: {train.return_number}
                          </span>
                        )}
                      </div>

                      {train.pantry_note && (
                        <p className="text-xs leading-relaxed text-[#475569]">
                          {train.pantry_note.replace(/➡️/g, '').trim()}
                        </p>
                      )}

                      {/* Direct Actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onTrackLiveTrain(train.number, selectedDateIso)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#1F8A3D] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#197332] cursor-pointer whitespace-nowrap"
                        >
                          <Train className="h-3.5 w-3.5" aria-hidden="true" />
                          Live Status
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenSchedule(train.number)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#1560BD] hover:text-[#1560BD] cursor-pointer whitespace-nowrap"
                        >
                          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                          Full Timetable
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewRouteMap(train.number, selectedDateIso)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] transition-colors hover:border-[#1560BD] hover:text-[#1560BD] cursor-pointer whitespace-nowrap"
                        >
                          <Map className="h-3.5 w-3.5" aria-hidden="true" />
                          Live Map
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Quiet required Loko attribution */}
        <p className="mt-5 px-4 text-center text-xs text-[#64748B]">
          <a
            href="https://loko.devh.in"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#1560BD] hover:underline"
          >
            Train data by Loko
          </a>{' '}
          · Tap any train row to see full running days, coaches, and live tracking
        </p>
      </main>

      {/* Bottom Action Bar matching screenshot */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#CBD9EA] bg-[#EBF2FA]">
        <button
          type="button"
          onClick={onOpenPnr}
          className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 text-sm font-medium text-[#1F2937] transition-colors hover:bg-[#DCE8F7] cursor-pointer sm:px-5"
        >
          <span>Check PNR status</span>
          <ChevronRight className="h-4 w-4 text-[#526071]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
