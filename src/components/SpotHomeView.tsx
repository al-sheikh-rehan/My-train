import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import {
  POPULAR_TRAINS,
  getTodayIstIsoDate,
  searchStations,
  searchTrains,
  searchTrainsBetweenStations,
} from '../lib/lokoApi';
import {
  LokoApiError,
  RecentTrainSearch,
  RouteSearchResponse,
  StationSuggestion,
  TrainSearchSuggestion,
} from '../types/railway';
import { ErrorBanner } from './ErrorBanner';

interface SpotHomeViewProps {
  recentTrains: RecentTrainSearch[];
  onTrackLiveTrain: (trainNumber: string, dateIso: string) => void;
  onOpenStationBoard: (stationCode: string) => void;
  onOpenSchedule: (trainNumber: string) => void;
  onRouteResultsFound: (
    result: RouteSearchResponse,
    from: StationSuggestion,
    to: StationSuggestion
  ) => void;
  onClearRecent: () => void;
}

export function SpotHomeView({
  recentTrains,
  onTrackLiveTrain,
  onOpenStationBoard,
  onOpenSchedule,
  onRouteResultsFound,
  onClearRecent,
}: SpotHomeViewProps) {
  const todayIst = getTodayIstIsoDate();

  // From / To route search
  const [fromStation, setFromStation] = useState<StationSuggestion>({
    code: 'NDLS',
    name: 'New Delhi',
  });
  const [toStation, setToStation] = useState<StationSuggestion>({
    code: 'HWH',
    name: 'Howrah Jn',
  });
  const [fromInput, setFromInput] = useState('New Delhi');
  const [toInput, setToInput] = useState('Howrah Jn');
  const [fromSuggestions, setFromSuggestions] = useState<StationSuggestion[]>([]);
  const [toSuggestions, setToSuggestions] = useState<StationSuggestion[]>([]);
  const [activeStationField, setActiveStationField] = useState<'from' | 'to' | null>(null);

  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<LokoApiError | null>(null);

  // Train search card
  const [trainQuery, setTrainQuery] = useState('12841');
  const [trainCodeBadge, setTrainCodeBadge] = useState('12841');
  const [trainSuggestions, setTrainSuggestions] = useState<TrainSearchSuggestion[]>([]);
  const [showTrainSuggest, setShowTrainSuggest] = useState(false);

  // Live station board card
  const [stationQuery, setStationQuery] = useState('New Delhi');
  const [stationCodeBadge, setStationCodeBadge] = useState('NDLS');
  const [stationSuggestions, setStationSuggestions] = useState<StationSuggestion[]>([]);
  const [showStationSuggest, setShowStationSuggest] = useState(false);

  const routeBoxRef = useRef<HTMLDivElement>(null);
  const trainBoxRef = useRef<HTMLFormElement>(null);
  const stationBoxRef = useRef<HTMLFormElement>(null);
  const skipFromRef = useRef(true);
  const skipToRef = useRef(true);
  const skipTrainRef = useRef(true);
  const skipStationRef = useRef(true);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (routeBoxRef.current && !routeBoxRef.current.contains(e.target as Node)) {
        setActiveStationField(null);
      }
      if (trainBoxRef.current && !trainBoxRef.current.contains(e.target as Node)) {
        setShowTrainSuggest(false);
      }
      if (stationBoxRef.current && !stationBoxRef.current.contains(e.target as Node)) {
        setShowStationSuggest(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // From autocomplete
  useEffect(() => {
    if (skipFromRef.current) {
      skipFromRef.current = false;
      return;
    }
    const q = fromInput.trim();
    if (q.length < 2) {
      setFromSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchStations(q);
        setFromSuggestions(res.slice(0, 6));
      } catch {
        setFromSuggestions([]);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [fromInput]);

  // To autocomplete
  useEffect(() => {
    if (skipToRef.current) {
      skipToRef.current = false;
      return;
    }
    const q = toInput.trim();
    if (q.length < 2) {
      setToSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchStations(q);
        setToSuggestions(res.slice(0, 6));
      } catch {
        setToSuggestions([]);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [toInput]);

  // Train card autocomplete
  useEffect(() => {
    if (skipTrainRef.current) {
      skipTrainRef.current = false;
      return;
    }
    const q = trainQuery.trim();
    if (/^\d{4,5}$/.test(q)) {
      setTrainCodeBadge(q);
    }
    if (q.length < 2) {
      setTrainSuggestions([]);
      setShowTrainSuggest(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchTrains(q);
        setTrainSuggestions(res.slice(0, 6));
        setShowTrainSuggest(res.length > 0);
      } catch {
        setTrainSuggestions([]);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [trainQuery]);

  // Live station card autocomplete
  useEffect(() => {
    if (skipStationRef.current) {
      skipStationRef.current = false;
      return;
    }
    const q = stationQuery.trim();
    if (/^[A-Za-z]{2,5}$/.test(q)) {
      setStationCodeBadge(q.toUpperCase());
    }
    if (q.length < 2) {
      setStationSuggestions([]);
      setShowStationSuggest(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchStations(q);
        setStationSuggestions(res.slice(0, 6));
        setShowStationSuggest(res.length > 0);
      } catch {
        setStationSuggestions([]);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [stationQuery]);

  const handleSwapStations = () => {
    skipFromRef.current = true;
    skipToRef.current = true;
    const prevFrom = fromStation;
    const prevFromText = fromInput;
    setFromStation(toStation);
    setFromInput(toInput);
    setToStation(prevFrom);
    setToInput(prevFromText);
  };

  const handleFindTrains = async (e: FormEvent) => {
    e.preventDefault();
    setRouteError(null);
    setActiveStationField(null);
    setRouteLoading(true);

    try {
      let fromObj: StationSuggestion = fromStation;
      let toObj: StationSuggestion = toStation;

      if (!fromInput.trim() || !toInput.trim()) {
        throw new LokoApiError('Please enter both From and To stations.', 'VALIDATION');
      }

      if (fromInput.trim().toUpperCase() !== fromStation.code && fromInput.trim() !== fromStation.name) {
        const matched = await searchStations(fromInput.trim());
        if (matched.length > 0) {
          fromObj = matched[0];
          skipFromRef.current = true;
          setFromStation(matched[0]);
          setFromInput(matched[0].name);
        } else {
          fromObj = { code: fromInput.trim().toUpperCase(), name: fromInput.trim() };
        }
      }

      if (toInput.trim().toUpperCase() !== toStation.code && toInput.trim() !== toStation.name) {
        const matched = await searchStations(toInput.trim());
        if (matched.length > 0) {
          toObj = matched[0];
          skipToRef.current = true;
          setToStation(matched[0]);
          setToInput(matched[0].name);
        } else {
          toObj = { code: toInput.trim().toUpperCase(), name: toInput.trim() };
        }
      }

      const res = await searchTrainsBetweenStations(fromObj.code, toObj.code, todayIst);
      onRouteResultsFound(res, fromObj, toObj);
    } catch (err) {
      setRouteError(
        err instanceof LokoApiError
          ? err
          : new LokoApiError('Could not find trains between these stations.', 'API')
      );
    } finally {
      setRouteLoading(false);
    }
  };

  const handleTrainCardSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = trainQuery.trim();
    const numMatch = raw.match(/^(\d{4,5})/);
    if (numMatch) {
      onTrackLiveTrain(numMatch[1], todayIst);
      return;
    }
    if (trainSuggestions.length > 0) {
      onTrackLiveTrain(trainSuggestions[0].trainNumber, todayIst);
      return;
    }
    if (raw.length >= 2) {
      try {
        const matched = await searchTrains(raw);
        if (matched.length > 0) {
          onTrackLiveTrain(matched[0].trainNumber, todayIst);
          return;
        }
      } catch {
        // Fallback below
      }
    }
    if (trainCodeBadge) {
      onTrackLiveTrain(trainCodeBadge, todayIst);
    }
  };

  const handleStationCardSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = stationQuery.trim();
    if (!raw) return;
    if (/^[A-Za-z]{2,5}$/.test(raw)) {
      onOpenStationBoard(raw.toUpperCase());
      return;
    }
    if (stationSuggestions.length > 0) {
      onOpenStationBoard(stationSuggestions[0].code);
      return;
    }
    if (stationCodeBadge && raw === stationCodeBadge) {
      onOpenStationBoard(stationCodeBadge);
      return;
    }
    try {
      const matched = await searchStations(raw);
      if (matched.length > 0) {
        onOpenStationBoard(matched[0].code);
        return;
      }
    } catch {
      // Fallback
    }
    onOpenStationBoard(stationCodeBadge || raw.toUpperCase());
  };

  const historyItems =
    recentTrains.length > 0
      ? recentTrains
      : POPULAR_TRAINS.map((p) => ({
          trainNumber: p.trainNumber,
          trainName: p.trainName,
          date: todayIst,
          source:
            p.trainNumber === '12841'
              ? 'HWH'
              : p.trainNumber === '12951'
                ? 'MMCT'
                : p.trainNumber === '12301'
                  ? 'HWH'
                  : 'NDLS',
          destination:
            p.trainNumber === '12841'
              ? 'MAS'
              : p.trainNumber === '12951'
                ? 'NDLS'
                : p.trainNumber === '12301'
                  ? 'NDLS'
                  : 'BSB',
          searchedAt: '',
        }));

  const isRealHistory = recentTrains.length > 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.08fr_0.92fr] lg:items-start">
        {/* Left Column: Stacked classic search cards */}
        <div className="space-y-3.5">
          {/* Card 1: From Station -> To Station + Find trains */}
          <div
            ref={routeBoxRef}
            className="rounded-lg border border-[#DDE3EA] bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.08)] sm:p-4"
          >
            <form onSubmit={handleFindTrains}>
              <div className="relative">
                {/* Vertical dotted route connector on left */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[7px] top-[24px] bottom-[24px] flex flex-col items-center justify-between"
                >
                  <span className="h-3 w-3 rounded-full border-2 border-[#6B7280] bg-white" />
                  <span className="my-1 flex-1 border-l-2 border-dotted border-[#9CA3AF]" />
                  <span className="h-3 w-3 rounded-full border-2 border-[#6B7280] bg-white" />
                </div>

                {/* From Row */}
                <div className="relative flex items-center gap-2.5 pl-7 py-2.5 pr-10">
                  <span className="shrink-0 rounded bg-[#1560BD] px-2 py-0.5 font-mono text-xs font-semibold text-white min-w-[44px] text-center">
                    {fromStation.code || 'FRM'}
                  </span>
                  <input
                    type="text"
                    value={fromInput}
                    onFocus={() => setActiveStationField('from')}
                    onChange={(e) => {
                      setFromInput(e.target.value);
                      setActiveStationField('from');
                    }}
                    placeholder="From station"
                    aria-label="From station"
                    className="w-full min-w-0 bg-transparent text-[15px] font-medium text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none"
                  />
                  {fromInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromInput('');
                        setFromStation({ code: '', name: '' });
                        setFromSuggestions([]);
                      }}
                      aria-label="Clear from station"
                      className="absolute right-1.5 rounded-full p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}

                  {activeStationField === 'from' && fromSuggestions.length > 0 && (
                    <ul className="absolute left-7 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg">
                      {fromSuggestions.map((s) => (
                        <li key={s.code}>
                          <button
                            type="button"
                            onClick={() => {
                              skipFromRef.current = true;
                              setFromStation(s);
                              setFromInput(s.name);
                              setActiveStationField(null);
                              setFromSuggestions([]);
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[#F1F5F9] cursor-pointer"
                          >
                            <span className="truncate font-medium text-[#111827]">{s.name}</span>
                            <span className="font-mono text-xs font-semibold text-[#1560BD]">
                              {s.code}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Hairline divider + floating circular Swap button */}
                <div className="relative ml-7 border-t border-[#E5E7EB]">
                  <button
                    type="button"
                    onClick={handleSwapStations}
                    aria-label="Swap from and to stations"
                    title="Swap stations"
                    className="absolute right-8 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#D1D5DB] bg-white text-[#1F8A3D] shadow-sm transition-colors hover:bg-[#F0FDF4] cursor-pointer"
                  >
                    <ArrowDownUp className="h-4 w-4" />
                  </button>
                </div>

                {/* To Row */}
                <div className="relative flex items-center gap-2.5 pl-7 py-2.5 pr-10">
                  <span className="shrink-0 rounded bg-[#1560BD] px-2 py-0.5 font-mono text-xs font-semibold text-white min-w-[44px] text-center">
                    {toStation.code || 'TO'}
                  </span>
                  <input
                    type="text"
                    value={toInput}
                    onFocus={() => setActiveStationField('to')}
                    onChange={(e) => {
                      setToInput(e.target.value);
                      setActiveStationField('to');
                    }}
                    placeholder="To station"
                    aria-label="To station"
                    className="w-full min-w-0 bg-transparent text-[15px] font-medium text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none"
                  />
                  {toInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setToInput('');
                        setToStation({ code: '', name: '' });
                        setToSuggestions([]);
                      }}
                      aria-label="Clear to station"
                      className="absolute right-1.5 rounded-full p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}

                  {activeStationField === 'to' && toSuggestions.length > 0 && (
                    <ul className="absolute left-7 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg">
                      {toSuggestions.map((s) => (
                        <li key={s.code}>
                          <button
                            type="button"
                            onClick={() => {
                              skipToRef.current = true;
                              setToStation(s);
                              setToInput(s.name);
                              setActiveStationField(null);
                              setToSuggestions([]);
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[#F1F5F9] cursor-pointer"
                          >
                            <span className="truncate font-medium text-[#111827]">{s.name}</span>
                            <span className="font-mono text-xs font-semibold text-[#1560BD]">
                              {s.code}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={routeLoading}
                className="mt-3 h-11 w-full rounded-md bg-[#1F8A3D] text-[15px] font-semibold text-white transition-colors hover:bg-[#197332] disabled:opacity-60 cursor-pointer"
              >
                {routeLoading ? 'Finding trains…' : 'Find trains'}
              </button>
            </form>
          </div>

          {/* Card 2: Spot Train by Number or Name */}
          <form
            ref={trainBoxRef}
            onSubmit={handleTrainCardSubmit}
            className="relative flex items-center gap-2 rounded-lg border border-[#DDE3EA] bg-white p-2.5 pl-3 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
          >
            <span className="shrink-0 rounded bg-[#1560BD] px-2 py-0.5 font-mono text-xs font-semibold text-white tabular-nums min-w-[52px] text-center">
              {trainCodeBadge || 'TRAIN'}
            </span>
            <input
              type="text"
              value={trainQuery}
              onFocus={() => {
                if (trainSuggestions.length > 0) setShowTrainSuggest(true);
              }}
              onChange={(e) => setTrainQuery(e.target.value)}
              placeholder="Train number or name"
              aria-label="Spot train by number or name"
              className="w-full min-w-0 bg-transparent text-[15px] font-medium text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none"
            />
            {trainQuery && (
              <button
                type="button"
                onClick={() => {
                  setTrainQuery('');
                  setTrainSuggestions([]);
                  setShowTrainSuggest(false);
                }}
                aria-label="Clear train search"
                className="shrink-0 rounded-full p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Search live train status"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#1F8A3D] text-white transition-colors hover:bg-[#197332] cursor-pointer"
            >
              <Search className="h-5 w-5" />
            </button>

            {showTrainSuggest && trainSuggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-60 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg">
                {trainSuggestions.map((item) => (
                  <li key={item.trainNumber}>
                    <button
                      type="button"
                      onClick={() => {
                        skipTrainRef.current = true;
                        setTrainCodeBadge(item.trainNumber);
                        setTrainQuery(item.trainName);
                        setShowTrainSuggest(false);
                        onTrackLiveTrain(item.trainNumber, todayIst);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      <span className="truncate font-medium text-[#111827]">{item.trainName}</span>
                      <span className="font-mono text-xs font-semibold text-[#1560BD] tabular-nums">
                        {item.trainNumber}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          {/* Card 3: Live Station Board Search */}
          <form
            ref={stationBoxRef}
            onSubmit={handleStationCardSubmit}
            className="relative flex items-center gap-2 rounded-lg border border-[#DDE3EA] bg-white p-2.5 pl-3 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
          >
            <span className="shrink-0 rounded bg-[#1560BD] px-2 py-0.5 font-mono text-xs font-semibold text-white min-w-[52px] text-center">
              {stationCodeBadge || 'STN'}
            </span>
            <input
              type="text"
              value={stationQuery}
              onFocus={() => {
                if (stationSuggestions.length > 0) setShowStationSuggest(true);
              }}
              onChange={(e) => setStationQuery(e.target.value)}
              placeholder="Station live arrivals / departures"
              aria-label="Search station board"
              className="w-full min-w-0 bg-transparent text-[15px] font-medium text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none"
            />
            {stationQuery && (
              <button
                type="button"
                onClick={() => {
                  setStationQuery('');
                  setStationSuggestions([]);
                  setShowStationSuggest(false);
                }}
                aria-label="Clear station search"
                className="shrink-0 rounded-full p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Search station board"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#1F8A3D] text-white transition-colors hover:bg-[#197332] cursor-pointer"
            >
              <Search className="h-5 w-5" />
            </button>

            {showStationSuggest && stationSuggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-60 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white py-1 shadow-lg">
                {stationSuggestions.map((s) => (
                  <li key={s.code}>
                    <button
                      type="button"
                      onClick={() => {
                        skipStationRef.current = true;
                        setStationCodeBadge(s.code);
                        setStationQuery(s.name);
                        setShowStationSuggest(false);
                        onOpenStationBoard(s.code);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      <span className="truncate font-medium text-[#111827]">{s.name}</span>
                      <span className="font-mono text-xs font-semibold text-[#1560BD]">
                        {s.code}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
        </div>

        {/* Right Column: SEARCH HISTORY (just like the reference screenshot) */}
        <section className="rounded-lg border border-[#DDE3EA] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
            <h2 className="text-xs font-semibold tracking-wider text-[#64748B]">
              {isRealHistory ? 'SEARCH HISTORY' : 'POPULAR TRAINS'}
            </h2>
            {isRealHistory && (
              <button
                type="button"
                onClick={onClearRecent}
                className="text-xs font-medium text-[#1560BD] hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <ul className="divide-y divide-[#E5E7EB]">
            {historyItems.map((item) => (
              <li key={`${item.trainNumber}-${item.date}`}>
                <button
                  type="button"
                  onClick={() => onTrackLiveTrain(item.trainNumber, item.date || todayIst)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#F4F7FB] cursor-pointer"
                >
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="shrink-0 font-mono text-sm font-medium text-[#111827] tabular-nums">
                      {item.trainNumber}
                    </span>
                    <span className="truncate text-sm text-[#1F2937]">
                      {item.trainName || 'Express Train'}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {item.source && item.destination && (
                      <span className="font-mono text-xs font-medium text-[#374151]">
                        {item.source} - {item.destination}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 text-[#1F8A3D]" aria-hidden="true" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* Keep Popular Train shortcuts visible alongside Search History */}
        {isRealHistory && (
          <section className="rounded-lg border border-[#DDE3EA] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08)] overflow-hidden lg:col-start-2">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-2.5">
              <h2 className="text-xs font-semibold tracking-wider text-[#64748B]">
                POPULAR TRAINS
              </h2>
            </div>
            <div className="flex flex-wrap gap-2 p-3.5">
              {POPULAR_TRAINS.map((preset) => (
                <button
                  key={preset.trainNumber}
                  type="button"
                  onClick={() => onTrackLiveTrain(preset.trainNumber, todayIst)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DDE3EA] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#1560BD] hover:bg-[#EBF2FA] hover:text-[#1560BD] cursor-pointer"
                >
                  <span className="font-mono font-semibold text-[#1560BD] tabular-nums">
                    {preset.trainNumber}
                  </span>
                  <span className="truncate">{preset.trainName}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Route Search Error */}
      {routeError && <ErrorBanner error={routeError} />}
    </div>
  );
}
