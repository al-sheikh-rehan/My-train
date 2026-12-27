import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Map,
  RefreshCw,
  Share2,
  Ticket,
  Train,
  X,
} from 'lucide-react';
import {
  describeBerthType,
  describeQuota,
  describeTravelClass,
  fetchLiveTrainStatus,
  fetchPnrDetails,
  fetchTrainFacts,
  fetchTrainSchedule,
  formatDelayLabel,
  formatMinutes,
  formatPassengerStatusTone,
  formatRunningDays,
  formatRunningStatus,
  isValidPnr,
  parseDojToIso,
  parseTimeMinutes,
} from '../lib/lokoApi';
import {
  LiveTrainStatusResponse,
  LokoApiError,
  PnrDetailsResponse,
  RecentPnrSearch,
  TrainFactsResponse,
  TrainScheduleResponse,
} from '../types/railway';
import { ErrorBanner } from './ErrorBanner';

interface PnrStatusViewProps {
  initialPnr: string;
  initialAutoFetchKey: number;
  recentPnrs: RecentPnrSearch[];
  onTrackLiveTrain: (trainNumber: string, dateIso: string) => void;
  onOpenSchedule: (trainNumber: string) => void;
  onViewRouteMap: (trainNumber: string, dateIso: string) => void;
  onRecordRecentPnr: (entry: {
    pnr: string;
    trainNumber?: string;
    trainName?: string;
    doj?: string;
    boardingCode?: string;
    destinationCode?: string;
  }) => void;
}

const KNOWN_PNR_KEYS = new Set([
  'pnr',
  'train_number',
  'train_name',
  'doj',
  'quota',
  'class',
  'chart_prepared',
  'boarding_station',
  'destination_station',
  'passenger_count',
  'passengers',
  'error',
  'message',
]);

function formatExtraKeyLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatExtraValue(key: string, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (key.toLowerCase().includes('fare')) return `₹${value.toLocaleString('en-IN')}`;
    if (key.toLowerCase().includes('dist')) return `${value} km`;
    return String(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (key.toLowerCase().includes('fare') && !trimmed.startsWith('₹')) {
      return `₹${trimmed}`;
    }
    return trimmed;
  }
  return null;
}

export function PnrStatusView({
  initialPnr,
  initialAutoFetchKey,
  recentPnrs,
  onTrackLiveTrain,
  onOpenSchedule,
  onViewRouteMap,
  onRecordRecentPnr,
}: PnrStatusViewProps) {
  const [pnrInput, setPnrInput] = useState(initialPnr || '');
  const [activePnr, setActivePnr] = useState<string | null>(null);
  const [data, setData] = useState<PnrDetailsResponse | null>(null);
  const [facts, setFacts] = useState<TrainFactsResponse | null>(null);
  const [schedule, setSchedule] = useState<TrainScheduleResponse | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveTrainStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingExtras, setLoadingExtras] = useState(false);
  const [error, setError] = useState<LokoApiError | null>(null);
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  const runPnrLookup = async (rawPnr: string) => {
    const clean = rawPnr.replace(/\D/g, '').slice(0, 10);
    setPnrInput(clean);
    setError(null);
    setLoading(true);
    setFacts(null);
    setSchedule(null);
    setLiveStatus(null);
    setActivePnr(clean);

    try {
      const result = await fetchPnrDetails(clean);
      setData(result);
      onRecordRecentPnr({
        pnr: result.pnr || clean,
        trainNumber: result.train_number,
        trainName: result.train_name,
        doj: result.doj,
        boardingCode: result.boarding_station?.code,
        destinationCode: result.destination_station?.code,
      });

      // Enrich with full train details, timetable segment, and live status in parallel
      if (result.train_number) {
        const isoDoj = parseDojToIso(result.doj);
        setLoadingExtras(true);
        Promise.all([
          fetchTrainFacts(result.train_number),
          fetchTrainSchedule(result.train_number).catch(() => null),
          isoDoj
            ? fetchLiveTrainStatus(result.train_number, isoDoj).catch(() => null)
            : Promise.resolve(null),
        ])
          .then(([factsRes, scheduleRes, liveRes]) => {
            setFacts(factsRes);
            setSchedule(scheduleRes);
            setLiveStatus(liveRes);
          })
          .finally(() => setLoadingExtras(false));
      }
    } catch (err) {
      setData(null);
      if (err instanceof LokoApiError) {
        setError(err);
      } else {
        setError(new LokoApiError('Something went wrong while fetching PNR details.', 'API'));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialAutoFetchKey > 0 && initialPnr) {
      runPnrLookup(initialPnr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAutoFetchKey]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runPnrLookup(pnrInput);
  };

  const handleCopyPnr = async () => {
    const target = data?.pnr || activePnr;
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted
    }
  };

  const handleShareDetails = async () => {
    if (!data) return;
    const pnrNum = data.pnr || activePnr || '';
    const lines = [
      `PNR: ${pnrNum} — ${data.train_number || ''} ${data.train_name || ''}`.trim(),
      data.doj ? `Date: ${data.doj}` : '',
      data.boarding_station?.code && data.destination_station?.code
        ? `Route: ${data.boarding_station.code} → ${data.destination_station.code}`
        : '',
      `Chart: ${data.chart_prepared ? 'Prepared' : 'Not Prepared'}`,
      ...(data.passengers || []).map(
        (p, idx) =>
          `P${p.number ?? idx + 1}: ${p.current_status || '—'}${p.coach ? ` (${p.coach}${p.berth ? `-${p.berth}` : ''})` : ''}`
      ),
      'via My train (Train data by Loko)',
    ].filter(Boolean);
    const text = lines.join('\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: `PNR ${pnrNum} — My train`, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShared(true);
      window.setTimeout(() => setShared(false), 1800);
    } catch {
      // Ignore canceled share
    }
  };

  // Derive boarding → destination segment details from schedule
  const segmentInfo = useMemo(() => {
    if (!data || !schedule?.stations || schedule.stations.length === 0) return null;
    const fromCode = data.boarding_station?.code?.toUpperCase();
    const toCode = data.destination_station?.code?.toUpperCase();
    if (!fromCode || !toCode) return null;

    const allStops = schedule.stations.filter((s) => s.is_stop !== false);
    const fromIdx = allStops.findIndex((s) => s.code.toUpperCase() === fromCode);
    const toIdx = allStops.findIndex((s) => s.code.toUpperCase() === toCode);
    if (fromIdx < 0 || toIdx <= fromIdx) return null;

    const fromStop = allStops[fromIdx];
    const toStop = allStops[toIdx];
    const distanceKm = Math.max(
      0,
      Math.round((toStop.distance_km || 0) - (fromStop.distance_km || 0))
    );
    const intermediateHalts = Math.max(0, toIdx - fromIdx - 1);

    const depMins = parseTimeMinutes(fromStop.dep_time || data.boarding_station?.departure_time);
    const arrMins = parseTimeMinutes(toStop.arr_time || data.destination_station?.arrival_time);
    const dayDiff = (toStop.day || 1) - (fromStop.day || 1);
    let durationMins: number | null = null;
    if (Number.isFinite(depMins) && depMins < 1500 && Number.isFinite(arrMins) && arrMins < 1500) {
      durationMins = dayDiff * 1440 + arrMins - depMins;
      if (durationMins < 0) durationMins += 1440;
    }

    return {
      depTime: fromStop.dep_time || data.boarding_station?.departure_time,
      depPlatform: data.boarding_station?.platform || fromStop.platform,
      arrTime: toStop.arr_time || data.destination_station?.arrival_time,
      arrPlatform: data.destination_station?.platform || toStop.platform,
      distanceKm,
      intermediateHalts,
      durationMins,
      dayDiff,
    };
  }, [data, schedule]);

  // Summarize passenger counts
  const passengerSummary = useMemo(() => {
    const list = data?.passengers || [];
    let cnf = 0;
    let rac = 0;
    let wl = 0;
    let can = 0;
    for (const p of list) {
      const tone = formatPassengerStatusTone(p.current_status).tone;
      if (tone === 'cnf') cnf++;
      else if (tone === 'rac') rac++;
      else if (tone === 'wl') wl++;
      else if (tone === 'can') can++;
    }
    return { total: list.length || data?.passenger_count || 0, cnf, rac, wl, can };
  }, [data]);

  // Collect any extra fields returned by Loko /api/v1/pnr-details
  const extraPnrFields = useMemo(() => {
    if (!data) return [];
    const items: { label: string; value: string }[] = [];
    for (const [k, v] of Object.entries(data)) {
      if (KNOWN_PNR_KEYS.has(k)) continue;
      const formatted = formatExtraValue(k, v);
      if (formatted) {
        items.push({ label: formatExtraKeyLabel(k), value: formatted });
      }
    }
    return items;
  }, [data]);

  const runningDays = useMemo(
    () => formatRunningDays(facts?.runs_on || schedule?.running_days),
    [facts?.runs_on, schedule?.running_days]
  );

  const liveRunningInfo = liveStatus
    ? formatRunningStatus(liveStatus.running_status || liveStatus['running status'])
    : null;
  const liveDelayInfo = liveStatus ? formatDelayLabel(liveStatus.delay) : null;

  const digitsCount = pnrInput.replace(/\D/g, '').length;
  const canSubmit = isValidPnr(pnrInput) && !loading;

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <section className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            PNR Status
          </h1>
          <p className="mt-1 text-sm text-[#526071]">
            Complete booking status, coach & berth, chart update, journey timing, running days,
            and live train position.
          </p>
        </div>
        <a
          href="https://loko.devh.in"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-semibold text-[#1560BD] hover:underline"
        >
          Train data by Loko
        </a>
      </section>

      {/* PNR Input Card */}
      <section className="rounded-lg border border-[#DDE3EA] bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.08)] sm:p-5">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="pnr-input" className="text-xs font-semibold text-[#334155]">
                10-digit PNR number
              </label>
              <span
                className={`font-mono text-xs tabular-nums ${
                  digitsCount === 10 ? 'font-semibold text-[#1F8A3D]' : 'text-[#64748B]'
                }`}
              >
                {digitsCount} / 10 digits
              </span>
            </div>
            <div className="relative">
              <Ticket
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#1560BD]"
                aria-hidden="true"
              />
              <input
                id="pnr-input"
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={pnrInput}
                onChange={(e) => setPnrInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Enter 10-digit PNR number"
                autoComplete="off"
                className="h-12 w-full rounded-md border border-[#CBD5E1] bg-white pl-10 pr-9 font-mono text-base font-semibold tracking-widest text-[#111827] tabular-nums placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[#94A3B8] focus:border-[#1560BD] focus:outline-none focus:ring-2 focus:ring-[#1560BD]/15"
              />
              {pnrInput && (
                <button
                  type="button"
                  onClick={() => setPnrInput('')}
                  aria-label="Clear PNR input"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="h-12 rounded-md bg-[#1F8A3D] px-7 text-sm font-semibold text-white transition-colors hover:bg-[#197332] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? 'Checking…' : 'Check PNR Details'}
          </button>
        </form>

        {/* Recent PNR quick-check chips */}
        {recentPnrs.length > 0 && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3">
            <span className="text-xs text-[#64748B]">Recent:</span>
            {recentPnrs.slice(0, 5).map((item) => (
              <button
                key={item.pnr}
                type="button"
                onClick={() => runPnrLookup(item.pnr)}
                className="rounded-md bg-[#EBF2FA] px-2.5 py-1 font-mono text-xs font-medium text-[#1560BD] transition-colors hover:bg-[#DCE8F7] cursor-pointer tabular-nums"
              >
                {item.pnr}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && (
        <ErrorBanner
          error={error}
          onRetry={activePnr && isValidPnr(activePnr) ? () => runPnrLookup(activePnr) : undefined}
        />
      )}

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading PNR details">
          <div className="h-48 animate-pulse rounded-lg bg-[#CBD5E1]" />
          <div className="h-36 animate-pulse rounded-lg border border-[#DDE3EA] bg-white" />
          <div className="h-44 animate-pulse rounded-lg border border-[#DDE3EA] bg-white" />
        </div>
      )}

      {!loading && !data && !error && (
        <section className="rounded-lg border border-dashed border-[#CBD5E1] bg-white px-6 py-12 text-center">
          <Ticket className="mx-auto h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#111827]">
            Enter a 10-digit PNR number
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#526071]">
            See full passenger confirmation, coach & berth details, chart status, boarding &
            arrival platforms, journey duration, running days, and live train status.
          </p>
        </section>
      )}

      {/* Full PNR Details Dossier */}
      {!loading && data && (
        <div className="space-y-4">
          {/* 1. Classic Blue Ticket Header */}
          <section className="overflow-hidden rounded-lg border border-[#DDE3EA] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08)]">
            <div className="bg-[#1560BD] p-5 text-white sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#DBEAFE]">
                    <span>PNR Number</span>
                    <button
                      type="button"
                      onClick={handleCopyPnr}
                      className="inline-flex items-center gap-1.5 rounded bg-white/15 px-2.5 py-0.5 font-mono text-sm font-bold tracking-wider text-white hover:bg-white/25 cursor-pointer tabular-nums"
                      title="Copy PNR"
                    >
                      {data.pnr || activePnr}
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[#BBF7D0]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    {copied && <span className="font-medium text-[#BBF7D0]">Copied</span>}
                  </div>

                  <h2
                    className="text-2xl font-bold tracking-tight text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {data.train_number && (
                      <span className="mr-2 rounded bg-white/15 px-2 py-0.5 font-mono text-lg font-semibold text-white tabular-nums">
                        {data.train_number}
                      </span>
                    )}
                    {data.train_name || 'Train Journey'}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#EFF6FF]">
                    {data.doj && (
                      <span>
                        Journey Date: <strong className="font-mono">{data.doj}</strong>
                      </span>
                    )}
                    {data.class && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{describeTravelClass(data.class)}</span>
                      </>
                    )}
                    {data.quota && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{describeQuota(data.quota)}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        data.chart_prepared ? 'text-[#BBF7D0]' : 'text-[#FEF08A]'
                      }`}
                    >
                      {data.chart_prepared ? 'Chart Prepared' : 'Chart Not Prepared'}
                    </span>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {data.train_number && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onTrackLiveTrain(data.train_number!, parseDojToIso(data.doj) || '')
                        }
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#1F8A3D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#197332] cursor-pointer whitespace-nowrap"
                      >
                        <Train className="h-3.5 w-3.5" aria-hidden="true" />
                        Track Live
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSchedule(data.train_number!)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/15 px-3 py-2 text-xs font-medium text-white hover:bg-white/25 cursor-pointer whitespace-nowrap"
                      >
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        Timetable
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onViewRouteMap(data.train_number!, parseDojToIso(data.doj) || '')
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/15 px-3 py-2 text-xs font-medium text-white hover:bg-white/25 cursor-pointer whitespace-nowrap"
                      >
                        <Map className="h-3.5 w-3.5" aria-hidden="true" />
                        Map
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleShareDetails}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/15 px-3 py-2 text-xs font-medium text-white hover:bg-white/25 cursor-pointer whitespace-nowrap"
                  >
                    {shared ? (
                      <Check className="h-3.5 w-3.5 text-[#BBF7D0]" aria-hidden="true" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {shared ? 'Copied' : 'Share'}
                  </button>
                  <button
                    type="button"
                    onClick={() => runPnrLookup(data.pnr || activePnr || '')}
                    aria-label="Refresh PNR status"
                    className="inline-flex items-center justify-center rounded-md border border-white/25 bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Boarding -> Distance/Duration -> Destination */}
            <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:p-6">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#64748B]">Boarding Station</p>
                <p className="text-lg font-bold text-[#111827]">
                  {data.boarding_station?.name || data.boarding_station?.code || '—'}
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#475569]">
                  {data.boarding_station?.code && (
                    <span className="rounded bg-[#EBF2FA] px-1.5 py-0.5 font-mono font-semibold text-[#1560BD]">
                      {data.boarding_station.code}
                    </span>
                  )}
                  {(segmentInfo?.depTime || data.boarding_station?.departure_time) && (
                    <span className="font-mono font-semibold text-[#111827] tabular-nums">
                      Dep {segmentInfo?.depTime || data.boarding_station?.departure_time}
                    </span>
                  )}
                  {segmentInfo?.depPlatform && segmentInfo.depPlatform !== '0' && (
                    <span className="font-mono">
                      PF {segmentInfo.depPlatform.replace(/;/g, '/')}
                    </span>
                  )}
                </div>
              </div>

              {/* Middle Journey Summary */}
              <div className="flex flex-col items-start gap-1 border-y border-[#E5E7EB] py-3 sm:items-center sm:border-y-0 sm:px-4 sm:py-0">
                {segmentInfo?.durationMins !== null && segmentInfo?.durationMins !== undefined ? (
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#1560BD] tabular-nums">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatMinutes(segmentInfo.durationMins)}
                  </span>
                ) : (
                  <ArrowRight className="h-5 w-5 text-[#94A3B8]" aria-hidden="true" />
                )}
                <div className="hidden h-[2px] w-28 bg-[#CBD5E1] sm:block" aria-hidden="true" />
                {segmentInfo && (
                  <span className="text-[11px] font-medium text-[#64748B] tabular-nums">
                    {segmentInfo.distanceKm > 0 ? `${segmentInfo.distanceKm} km` : ''}
                    {segmentInfo.distanceKm > 0 && segmentInfo.intermediateHalts > 0 ? ' · ' : ''}
                    {segmentInfo.intermediateHalts > 0
                      ? `${segmentInfo.intermediateHalts} halts`
                      : ''}
                  </span>
                )}
              </div>

              <div className="space-y-1 sm:text-right">
                <p className="text-xs font-medium text-[#64748B]">Destination Station</p>
                <p className="text-lg font-bold text-[#111827]">
                  {data.destination_station?.name || data.destination_station?.code || '—'}
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#475569] sm:justify-end">
                  {data.destination_station?.code && (
                    <span className="rounded bg-[#EBF2FA] px-1.5 py-0.5 font-mono font-semibold text-[#1560BD]">
                      {data.destination_station.code}
                    </span>
                  )}
                  {(segmentInfo?.arrTime || data.destination_station?.arrival_time) && (
                    <span className="font-mono font-semibold text-[#111827] tabular-nums">
                      Arr {segmentInfo?.arrTime || data.destination_station?.arrival_time}
                      {segmentInfo?.dayDiff && segmentInfo.dayDiff > 0
                        ? ` (+${segmentInfo.dayDiff}d)`
                        : ''}
                    </span>
                  )}
                  {segmentInfo?.arrPlatform && segmentInfo.arrPlatform !== '0' && (
                    <span className="font-mono">
                      PF {segmentInfo.arrPlatform.replace(/;/g, '/')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Integrated Live Running Status Strip */}
            {liveStatus && liveRunningInfo && liveDelayInfo && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] bg-[#F1F6FC] px-5 py-3 text-xs sm:px-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-[#111827]">Live Train Status:</span>
                  <span className="font-medium text-[#1560BD]">{liveRunningInfo.label}</span>
                  {liveStatus.curStn && (
                    <span className="font-mono text-[#334155]">
                      Current: <strong>{liveStatus.curStn}</strong>
                    </span>
                  )}
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      liveDelayInfo.tone === 'ontime' || liveDelayInfo.tone === 'early'
                        ? 'text-[#1F8A3D]'
                        : liveDelayInfo.tone === 'minor'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]'
                    }`}
                  >
                    {liveDelayInfo.text}
                  </span>
                </div>
                {liveStatus.lastUpdated && (
                  <span className="font-mono text-[11px] text-[#64748B]">
                    Updated {liveStatus.lastUpdated}
                  </span>
                )}
              </div>
            )}
          </section>

          {/* 2. Complete Passenger Status Details */}
          <section className="overflow-hidden rounded-lg border border-[#DDE3EA] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-5 py-3.5 sm:px-6">
              <h3 className="text-base font-semibold text-[#111827]">Passenger Status</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="font-medium text-[#475569]">
                  {passengerSummary.total} total
                </span>
                {passengerSummary.cnf > 0 && (
                  <span className="font-semibold text-[#1F8A3D]">
                    · {passengerSummary.cnf} CNF
                  </span>
                )}
                {passengerSummary.rac > 0 && (
                  <span className="font-semibold text-[#B45309]">
                    · {passengerSummary.rac} RAC
                  </span>
                )}
                {passengerSummary.wl > 0 && (
                  <span className="font-semibold text-[#B91C1C]">
                    · {passengerSummary.wl} WL
                  </span>
                )}
                {passengerSummary.can > 0 && (
                  <span className="font-semibold text-[#6B7280]">
                    · {passengerSummary.can} Cancelled
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-xs font-semibold text-[#526071]">
                    <th className="py-3 pl-5 pr-3 sm:pl-6">Passenger</th>
                    <th className="px-3 py-3">Booking Status</th>
                    <th className="px-3 py-3">Current Status</th>
                    <th className="px-3 py-3">Coach</th>
                    <th className="px-3 py-3">Berth / Seat</th>
                    <th className="py-3 pl-3 pr-5 text-right sm:pr-6">Berth Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {data.passengers && data.passengers.length > 0 ? (
                    data.passengers.map((p, idx) => {
                      const statusStyle = formatPassengerStatusTone(p.current_status);
                      const coachVal = p.current_coach || p.coach || p.booking_coach || '—';
                      const berthVal = p.current_berth || p.berth || p.booking_berth || '—';
                      const berthTypeRaw =
                        p.current_berth_type || p.berth_type || p.booking_berth_type;
                      return (
                        <tr key={p.number ?? idx} className="hover:bg-[#F8FAFC]">
                          <td className="py-3.5 pl-5 pr-3 font-medium text-[#111827] tabular-nums sm:pl-6">
                            Passenger {p.number ?? idx + 1}
                          </td>
                          <td className="px-3 py-3.5 font-mono text-xs text-[#475569] tabular-nums">
                            {p.booking_status || '—'}
                          </td>
                          <td className="px-3 py-3.5 font-mono text-xs font-bold tabular-nums">
                            <span
                              className={
                                statusStyle.tone === 'cnf'
                                  ? 'text-[#1F8A3D]'
                                  : statusStyle.tone === 'rac'
                                    ? 'text-[#B45309]'
                                    : statusStyle.tone === 'wl' || statusStyle.tone === 'can'
                                      ? 'text-[#B91C1C]'
                                      : 'text-[#111827]'
                              }
                            >
                              {statusStyle.label}
                            </span>
                          </td>
                          <td className="px-3 py-3.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                            {coachVal}
                          </td>
                          <td className="px-3 py-3.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                            {berthVal}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right text-sm text-[#334155] sm:pr-6">
                            {describeBerthType(berthTypeRaw)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-sm text-[#64748B]">
                        No passenger rows returned for this PNR.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Train Information, Running Days & Coach Summary */}
          {(facts || runningDays.length > 0 || extraPnrFields.length > 0 || loadingExtras) && (
            <section className="rounded-lg border border-[#DDE3EA] bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.08)] sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
                <h3 className="text-base font-semibold text-[#111827]">
                  Full Train & Ticket Details
                </h3>
                {loadingExtras && (
                  <span className="text-xs text-[#64748B]">Loading extra train details…</span>
                )}
              </div>

              {/* Extra PNR API metadata (Fare, booking date, chart time, etc.) */}
              {extraPnrFields.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {extraPnrFields.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5"
                    >
                      <p className="text-[11px] font-medium text-[#64748B]">{item.label}</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#111827]">{item.value}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Running Days */}
              {runningDays.length > 0 && (() => {
                const activeDays = runningDays.filter((d) => d.active).map((d) => d.day);
                const offDays = runningDays.filter((d) => !d.active).map((d) => d.day);
                const isDaily = offDays.length === 0;
                return (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#334155]">Weekly Running Days</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {runningDays.map((d) => (
                        <span
                          key={d.day}
                          className={`rounded px-2.5 py-1 font-mono text-xs font-semibold ${
                            d.active
                              ? 'bg-[#1560BD] text-white'
                              : 'bg-[#F1F5F9] text-[#94A3B8] line-through'
                          }`}
                        >
                          {d.day}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs text-[#475569]">
                      {isDaily ? (
                        <span className="font-medium text-[#1F8A3D]">Runs Daily (all 7 days)</span>
                      ) : (
                        <>
                          <span className="font-semibold text-[#1F8A3D]">Runs on:</span>{' '}
                          {activeDays.join(', ')}
                          <span className="mx-2 text-[#CBD5E1]">·</span>
                          <span className="font-semibold text-[#B91C1C]">Does not run:</span>{' '}
                          {offDays.join(', ')}
                        </>
                      )}
                    </p>
                  </div>
                );
              })()}

              {/* Train facts grid */}
              {facts && (
                <div className="grid gap-4 border-t border-[#E5E7EB] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  {facts.type && (
                    <div>
                      <p className="text-xs text-[#64748B]">Train Type</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#111827]">{facts.type}</p>
                    </div>
                  )}
                  {facts.distance_km !== undefined && (
                    <div>
                      <p className="text-xs text-[#64748B]">Full Route Distance</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                        {Math.round(facts.distance_km)} km
                        {facts.halts ? ` · ${facts.halts} halts` : ''}
                      </p>
                    </div>
                  )}
                  {facts.average_kmh !== undefined && (
                    <div>
                      <p className="text-xs text-[#64748B]">Average Speed</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                        {facts.average_kmh} km/h
                      </p>
                    </div>
                  )}
                  {facts.return_train && (
                    <div>
                      <p className="text-xs text-[#64748B]">Return Train No.</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[#1560BD] tabular-nums">
                        {facts.return_train}
                      </p>
                    </div>
                  )}
                  {facts.classes && facts.classes.length > 0 && (
                    <div className="sm:col-span-2">
                      <p className="text-xs text-[#64748B]">Available Classes</p>
                      <p className="mt-0.5 font-mono text-sm font-medium text-[#111827]">
                        {facts.classes.join(' · ')}
                      </p>
                    </div>
                  )}
                  {facts.longest_halt?.station && (
                    <div>
                      <p className="text-xs text-[#64748B]">Longest Halt</p>
                      <p className="mt-0.5 text-sm font-medium text-[#111827]">
                        {facts.longest_halt.station} ({facts.longest_halt.min}m)
                      </p>
                    </div>
                  )}
                  {facts.reverses_at && facts.reverses_at.length > 0 && (
                    <div>
                      <p className="text-xs text-[#64748B]">Loco Reversal</p>
                      <p className="mt-0.5 font-mono text-sm font-medium text-[#111827]">
                        {facts.reverses_at.join(', ')}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Coach Composition Counts */}
              {facts?.coach_count && Object.keys(facts.coach_count).length > 0 && (
                <div className="border-t border-[#E5E7EB] pt-4">
                  <p className="mb-2 text-xs font-semibold text-[#334155]">Coach Composition</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {Object.entries(facts.coach_count).map(([coachType, count]) => (
                      <span
                        key={coachType}
                        className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-[#111827] tabular-nums"
                      >
                        <strong className="uppercase">{coachType}</strong>: {count}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
