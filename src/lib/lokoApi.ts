import {
  LiveMapMeta,
  LiveMapResponse,
  LiveMapTrain,
  LiveTrainStatusResponse,
  LokoApiError,
  PnrDetailsResponse,
  RouteSearchResponse,
  StationBoardResponse,
  StationSuggestion,
  TrainFactsResponse,
  TrainPunctualityResponse,
  TrainRouteGeoJson,
  TrainScheduleResponse,
  TrainSearchSuggestion,
} from '../types/railway';

const LOKO_BASE_URL = 'https://lokox.devh.in';
const DEFAULT_TIMEOUT_MS = 15000;

function extractSafeUnblockUrl(text: string): string | undefined {
  const match = text.match(/https:\/\/loko\.devh\.in\/unblock\?id=[a-zA-Z0-9_-]+/);
  if (!match) return undefined;
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol === 'https:' && parsed.hostname === 'loko.devh.in') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function parseLokoResponse<T>(response: Response): Promise<T> {
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (trimmed.startsWith('Have a nice day!')) {
    throw new LokoApiError(
      'Loko temporarily blocked this request (usually due to a VPN, proxy, or automated IP). Turn off any VPN or request an unblock below.',
      'BLOCKED',
      extractSafeUnblockUrl(trimmed)
    );
  }

  if (response.status === 429) {
    let msg = 'Rate limit reached (4 requests/second). Please wait a moment and try again.';
    try {
      const json = JSON.parse(trimmed) as { error?: string; message?: string };
      if (json.error) msg = json.error;
      else if (json.message) msg = json.message;
    } catch {
      // Keep default message
    }
    throw new LokoApiError(msg, 'RATE_LIMIT');
  }

  if (response.status === 404) {
    throw new LokoApiError('No record found for the entered details.', 'NOT_FOUND');
  }

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    if (!response.ok) {
      throw new LokoApiError(
        `Request failed with status ${response.status}. Please try again shortly.`,
        'API'
      );
    }
    throw new LokoApiError('Received an unexpected response format from Loko.', 'API');
  }

  if (!response.ok) {
    const errObj = data as { error?: string; message?: string };
    const message =
      errObj?.error || errObj?.message || `Request failed with status ${response.status}.`;
    throw new LokoApiError(message, response.status === 400 ? 'VALIDATION' : 'API');
  }

  return data as T;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new LokoApiError(
        'The request timed out while waiting for Loko. Please check your connection and try again.',
        'NETWORK'
      );
    }
    throw new LokoApiError(
      'Unable to reach Loko right now. Check your internet connection or try again in a moment.',
      'NETWORK'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export function isValidTrainNumber(trainNumber: string): boolean {
  return /^\d{4,5}$/.test(trainNumber.trim());
}

export function isValidIsoDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date.trim());
}

export function isValidPnr(pnr: string): boolean {
  return /^\d{10}$/.test(pnr.trim());
}

export async function fetchLiveTrainStatus(
  trainNumber: string,
  date: string
): Promise<LiveTrainStatusResponse> {
  const cleanTrain = trainNumber.trim();
  const cleanDate = date.trim();

  if (!isValidTrainNumber(cleanTrain)) {
    throw new LokoApiError(
      'Enter a valid 4 or 5-digit Indian Railways train number (for example, 12841).',
      'VALIDATION'
    );
  }
  if (!isValidIsoDate(cleanDate)) {
    throw new LokoApiError('Select a valid start date in YYYY-MM-DD format.', 'VALIDATION');
  }

  const response = await fetchWithTimeout(`${LOKO_BASE_URL}/api/v1/train/live/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      train_number: cleanTrain,
      date: cleanDate,
    }),
  });

  const data = await parseLokoResponse<LiveTrainStatusResponse>(response);

  if (data.error) {
    throw new LokoApiError(data.error, 'NOT_FOUND');
  }

  if (!data.train_name && (!data.days_schedule || data.days_schedule.length === 0)) {
    throw new LokoApiError(
      `No running status found for train ${cleanTrain} on ${formatReadableIsoDate(cleanDate)}. Make sure you selected the day it left its first station.`,
      'NOT_FOUND'
    );
  }

  return data;
}

export async function fetchPnrDetails(pnr: string): Promise<PnrDetailsResponse> {
  const cleanPnr = pnr.trim();

  if (!isValidPnr(cleanPnr)) {
    throw new LokoApiError('Enter a valid 10-digit PNR number.', 'VALIDATION');
  }

  const response = await fetchWithTimeout(`${LOKO_BASE_URL}/api/v1/pnr-details`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      pnr: cleanPnr,
    }),
  });

  const data = await parseLokoResponse<PnrDetailsResponse>(response);

  if (data.error) {
    throw new LokoApiError(data.error, 'NOT_FOUND');
  }

  if (!data.train_number && (!data.passengers || data.passengers.length === 0)) {
    throw new LokoApiError(
      `No booking details found for PNR ${cleanPnr}. Please double-check all 10 digits.`,
      'NOT_FOUND'
    );
  }

  return data;
}

export async function searchTrains(query: string): Promise<TrainSearchSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const response = await fetchWithTimeout(
    `${LOKO_BASE_URL}/api/v1/search/train?q=${encodeURIComponent(trimmed)}`,
    { method: 'GET' },
    8000
  );

  const data = await parseLokoResponse<unknown>(response);
  if (!Array.isArray(data)) return [];

  const suggestions: TrainSearchSuggestion[] = [];
  for (const item of data.slice(0, 8)) {
    if (item && typeof item === 'object') {
      const entries = Object.entries(item as Record<string, unknown>);
      if (entries.length > 0) {
        const [trainNumber, trainName] = entries[0];
        if (trainNumber && typeof trainName === 'string') {
          suggestions.push({ trainNumber, trainName });
        }
      }
    }
  }
  return suggestions;
}

export async function resolveStationNames(
  stationCodes: string[]
): Promise<Record<string, string>> {
  const uniqueCodes = Array.from(
    new Set(stationCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  ).slice(0, 120);

  if (uniqueCodes.length === 0) return {};

  try {
    const response = await fetchWithTimeout(
      `${LOKO_BASE_URL}/api/v1/resolve/names`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          request_stations: uniqueCodes,
        }),
      },
      8000
    );

    const data = await parseLokoResponse<Record<string, unknown>>(response);
    const map: Record<string, string> = {};

    const candidates = [data.stations, data.station_names, data.result, data];
    for (const candidate of candidates) {
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        for (const [key, value] of Object.entries(candidate as Record<string, unknown>)) {
          if (typeof value === 'string' && value.trim()) {
            map[key.toUpperCase()] = value.trim();
          } else if (
            value &&
            typeof value === 'object' &&
            typeof (value as { name?: unknown }).name === 'string'
          ) {
            map[key.toUpperCase()] = ((value as { name: string }).name).trim();
          }
        }
        if (Object.keys(map).length > 0) break;
      }
    }
    return map;
  } catch {
    return {};
  }
}

export function getTodayIstIsoDate(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date());
  } catch {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
}

export function offsetIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function parseDojToIso(doj?: string): string | undefined {
  if (!doj) return undefined;
  const trimmed = doj.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
  return undefined;
}

export function formatReadableIsoDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDelayLabel(delayMins?: number): {
  text: string;
  tone: 'ontime' | 'minor' | 'major' | 'early' | 'unknown';
} {
  if (delayMins === undefined || delayMins === null || Number.isNaN(delayMins)) {
    return { text: '—', tone: 'unknown' };
  }
  const rounded = Math.round(delayMins);
  if (rounded === 0) return { text: 'On time', tone: 'ontime' };
  if (rounded < 0) return { text: `${formatMinutes(Math.abs(rounded))} early`, tone: 'early' };
  if (rounded <= 15) return { text: `${formatMinutes(rounded)} late`, tone: 'minor' };
  return { text: `${formatMinutes(rounded)} late`, tone: 'major' };
}

export function formatMinutes(mins: number): string {
  const total = Math.max(0, Math.round(mins));
  if (total < 60) return `${total}m`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatRunningStatus(status?: string): {
  label: string;
  tone: 'active' | 'ended' | 'upcoming' | 'cancelled';
} {
  const normalized = (status || '').toLowerCase().trim();
  if (normalized === 'running') return { label: 'Running', tone: 'active' };
  if (normalized === 'end' || normalized === 'ended' || normalized === 'arrived') {
    return { label: 'Journey Completed', tone: 'ended' };
  }
  if (normalized === 'cancelled' || normalized === 'canceled') {
    return { label: 'Cancelled', tone: 'cancelled' };
  }
  if (normalized === 'not_started' || normalized === 'not started' || normalized === 'scheduled') {
    return { label: 'Not Started', tone: 'upcoming' };
  }
  return { label: status ? status : 'Status Available', tone: 'upcoming' };
}

export function formatPassengerStatusTone(status?: string): {
  label: string;
  tone: 'cnf' | 'rac' | 'wl' | 'can' | 'other';
} {
  const upper = (status || '').toUpperCase().trim();
  if (!upper) return { label: 'Unknown', tone: 'other' };
  if (upper.includes('CAN') || upper.includes('RELEASED')) {
    return { label: status || 'Cancelled', tone: 'can' };
  }
  if (upper.includes('CNF') || upper.includes('CONFIRM')) {
    return { label: status || 'Confirmed', tone: 'cnf' };
  }
  if (upper.includes('RAC')) {
    return { label: status || 'RAC', tone: 'rac' };
  }
  if (upper.includes('WL')) {
    return { label: status || 'Waitlist', tone: 'wl' };
  }
  return { label: status || '—', tone: 'other' };
}

export const POPULAR_TRAINS: TrainSearchSuggestion[] = [
  { trainNumber: '12841', trainName: 'Coromandal Express' },
  { trainNumber: '12951', trainName: 'Mumbai Rajdhani' },
  { trainNumber: '12301', trainName: 'Howrah Rajdhani' },
  { trainNumber: '22436', trainName: 'Vande Bharat Express' },
];

export const POPULAR_STATIONS: StationSuggestion[] = [
  { code: 'NDLS', name: 'New Delhi' },
  { code: 'HWH', name: 'Howrah Jn' },
  { code: 'CSMT', name: 'Mumbai CSMT' },
  { code: 'MAS', name: 'MGR Chennai Ctrl' },
  { code: 'SBC', name: 'KSR Bengaluru' },
  { code: 'PNBE', name: 'Patna Jn' },
];

export async function searchStations(query: string): Promise<StationSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const response = await fetchWithTimeout(
    `${LOKO_BASE_URL}/api/v1/search/station?q=${encodeURIComponent(trimmed)}`,
    { method: 'GET' },
    8000
  );

  const data = await parseLokoResponse<unknown>(response);
  if (!Array.isArray(data)) return [];

  const results: StationSuggestion[] = [];
  for (const item of data.slice(0, 10)) {
    if (item && typeof item === 'object') {
      const obj = item as { code?: unknown; name?: unknown };
      if (typeof obj.code === 'string' && typeof obj.name === 'string') {
        results.push({ code: obj.code.toUpperCase(), name: obj.name });
      }
    }
  }
  return results;
}

export async function searchTrainsBetweenStations(
  fromCode: string,
  toCode: string,
  date?: string
): Promise<RouteSearchResponse> {
  const cleanFrom = fromCode.trim().toUpperCase();
  const cleanTo = toCode.trim().toUpperCase();

  if (!/^[A-Z0-9]{1,6}$/.test(cleanFrom) || !/^[A-Z0-9]{1,6}$/.test(cleanTo)) {
    throw new LokoApiError('Select valid From and To station codes.', 'VALIDATION');
  }
  if (cleanFrom === cleanTo) {
    throw new LokoApiError('From and To stations must be different.', 'VALIDATION');
  }

  const body: { from: string; to: string; date?: string } = {
    from: cleanFrom,
    to: cleanTo,
  };
  if (date && isValidIsoDate(date)) {
    body.date = date;
  }

  const response = await fetchWithTimeout(`${LOKO_BASE_URL}/api/v1/search/route`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = await parseLokoResponse<RouteSearchResponse>(response);
  if (data.error) {
    throw new LokoApiError(data.error, 'NOT_FOUND');
  }
  return data;
}

export async function fetchStationBoard(
  stationCode: string,
  options?: { hours?: number; show?: 'all' | 'arr' | 'dep' }
): Promise<StationBoardResponse> {
  const cleanCode = stationCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,6}$/.test(cleanCode)) {
    throw new LokoApiError('Enter a valid station code (for example, NDLS or HWH).', 'VALIDATION');
  }

  const params = new URLSearchParams();
  if (options?.hours) params.set('hours', String(options.hours));
  if (options?.show && options.show !== 'all') params.set('show', options.show);
  const qs = params.toString();

  const response = await fetchWithTimeout(
    `${LOKO_BASE_URL}/api/v1/station/${encodeURIComponent(cleanCode)}/board${qs ? `?${qs}` : ''}`,
    { method: 'GET' }
  );

  const data = await parseLokoResponse<StationBoardResponse>(response);
  if (data.error) {
    throw new LokoApiError(data.error, 'NOT_FOUND');
  }
  return data;
}

export async function fetchTrainSchedule(trainNumber: string): Promise<TrainScheduleResponse> {
  const cleanTrain = trainNumber.trim();
  if (!isValidTrainNumber(cleanTrain)) {
    throw new LokoApiError(
      'Enter a valid 4 or 5-digit train number (for example, 12841).',
      'VALIDATION'
    );
  }

  const response = await fetchWithTimeout(`${LOKO_BASE_URL}/api/v1/train/schedule`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ train: cleanTrain }),
  });

  const data = await parseLokoResponse<TrainScheduleResponse>(response);
  if (data.error) {
    throw new LokoApiError(data.error, 'NOT_FOUND');
  }
  if (!data.stations || data.stations.length === 0) {
    throw new LokoApiError(
      `No timetable found for train ${cleanTrain}. Please verify the train number.`,
      'NOT_FOUND'
    );
  }
  return data;
}

export async function fetchTrainPunctuality(
  trainNumber: string,
  days = 90
): Promise<TrainPunctualityResponse | null> {
  const cleanTrain = trainNumber.trim();
  if (!isValidTrainNumber(cleanTrain)) return null;

  try {
    const response = await fetchWithTimeout(
      `${LOKO_BASE_URL}/api/v1/train/${encodeURIComponent(cleanTrain)}/punctuality?days=${days}`,
      { method: 'GET' },
      10000
    );
    const data = await parseLokoResponse<TrainPunctualityResponse>(response);
    if (data.error || (!data.at_destination && !data.runs)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchTrainRouteGeoJson(
  trainNumber: string
): Promise<TrainRouteGeoJson | null> {
  const cleanTrain = trainNumber.trim();
  if (!isValidTrainNumber(cleanTrain)) return null;

  try {
    const response = await fetchWithTimeout(
      `${LOKO_BASE_URL}/api/v1/train/${encodeURIComponent(cleanTrain)}/route`,
      { method: 'GET' },
      12000
    );
    const data = await parseLokoResponse<TrainRouteGeoJson>(response);
    if (!data || !Array.isArray(data.features)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchLiveNetworkMap(): Promise<LiveMapResponse> {
  const response = await fetchWithTimeout(
    `${LOKO_BASE_URL}/api/v1/live/map`,
    { method: 'GET' },
    15000
  );

  const raw = await parseLokoResponse<{ data?: unknown[]; meta?: LiveMapMeta; error?: string }>(
    response
  );
  if (raw.error) {
    throw new LokoApiError(raw.error, 'API');
  }

  const trains: LiveMapTrain[] = [];
  if (Array.isArray(raw.data)) {
    for (const row of raw.data) {
      if (!Array.isArray(row) || row.length < 14) continue;
      const lat = Number(row[3]);
      const lng = Number(row[4]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      trains.push({
        trainNo: String(row[0] ?? ''),
        typeId: Number(row[1] ?? 0),
        dayOffset: Number(row[2] ?? 0),
        lat,
        lng,
        bearing: Number(row[5] ?? 0),
        delayMins: Number(row[6] ?? 0),
        departed: Number(row[7] ?? 0),
        isLive: Number(row[8] ?? 0),
        curStn: String(row[9] ?? ''),
        curKm: Number(row[10] ?? 0),
        nextStn: String(row[11] ?? ''),
        nextKm: Number(row[12] ?? 0),
        speed: Number(row[13] ?? 0),
      });
    }
  }

  return { trains, meta: raw.meta };
}

export function formatIsoTimeIst(isoString?: string): string {
  if (!isoString) return '—';
  const match = isoString.match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export function formatIsoShortDateIst(isoString?: string): string {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(isoString));
  } catch {
    return '';
  }
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function formatRunningDays(runningDays?: string): { day: string; active: boolean }[] {
  if (!runningDays) return [];
  const padded = runningDays.trim();
  if (padded.length === 7 && /^[01]{7}$/.test(padded)) {
    return WEEKDAY_LABELS.map((day, idx) => ({
      day,
      active: padded[idx] === '1',
    }));
  }
  return [];
}

export interface DayRunEntry {
  letter: string; // 'S' | 'M' | 'T' | 'W' | 'T' | 'F' | 'S'
  short: string; // 'Sun' | 'Mon' | ...
  full: string; // 'Sunday' | 'Monday' | ...
  bitIndex: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  active: boolean;
}

const SUNDAY_FIRST_DAYS: Omit<DayRunEntry, 'active'>[] = [
  { letter: 'S', short: 'Sun', full: 'Sunday', bitIndex: 0 },
  { letter: 'M', short: 'Mon', full: 'Monday', bitIndex: 1 },
  { letter: 'T', short: 'Tue', full: 'Tuesday', bitIndex: 2 },
  { letter: 'W', short: 'Wed', full: 'Wednesday', bitIndex: 3 },
  { letter: 'T', short: 'Thu', full: 'Thursday', bitIndex: 4 },
  { letter: 'F', short: 'Fri', full: 'Friday', bitIndex: 5 },
  { letter: 'S', short: 'Sat', full: 'Saturday', bitIndex: 6 },
];

/**
 * Decodes Loko's 7-bit departure_days bitmask (bit 0 = Sunday ... bit 6 = Saturday).
 * Verified against live API: 2026-12-26 (Saturday) + departure_days=64 => runs_today=true.
 */
export function decodeDepartureDays(bitmask?: number): {
  days: DayRunEntry[];
  isDaily: boolean;
  hasData: boolean;
  runsOnNames: string[];
  doesNotRunOnNames: string[];
} {
  if (bitmask === undefined || bitmask === null || !Number.isFinite(bitmask) || bitmask < 0) {
    return {
      days: SUNDAY_FIRST_DAYS.map((d) => ({ ...d, active: false })),
      isDaily: false,
      hasData: false,
      runsOnNames: [],
      doesNotRunOnNames: [],
    };
  }

  const days: DayRunEntry[] = SUNDAY_FIRST_DAYS.map((d) => ({
    ...d,
    active: (bitmask & (1 << d.bitIndex)) !== 0,
  }));

  const activeCount = days.filter((d) => d.active).length;
  return {
    days,
    isDaily: activeCount === 7,
    hasData: activeCount > 0,
    runsOnNames: days.filter((d) => d.active).map((d) => d.short),
    doesNotRunOnNames: days.filter((d) => !d.active).map((d) => d.short),
  };
}

export function getWeekdayIndexForIsoDate(isoDate?: string): number {
  if (!isoDate || !isValidIsoDate(isoDate)) return new Date().getDay();
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function formatTime12h(hhmm?: string): string {
  if (!hhmm) return '—';
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return hhmm;
  const h24 = parseInt(match[1], 10);
  const mins = match[2];
  if (Number.isNaN(h24)) return hhmm;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins} ${suffix}`;
}

export function parseTimeMinutes(hhmm?: string): number {
  if (!hhmm) return Number.MAX_SAFE_INTEGER;
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return Number.MAX_SAFE_INTEGER;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

export function parseDurationMinutes(duration?: string): number {
  if (!duration) return Number.MAX_SAFE_INTEGER;
  const hMatch = duration.match(/(\d+)\s*h/i);
  const mMatch = duration.match(/(\d+)\s*m/i);
  const h = hMatch ? parseInt(hMatch[1], 10) : 0;
  const m = mMatch ? parseInt(mMatch[1], 10) : 0;
  if (!hMatch && !mMatch) return Number.MAX_SAFE_INTEGER;
  return h * 60 + m;
}

export function formatDurationDisplay(duration?: string): string {
  if (!duration) return '';
  return duration
    .replace(/(\d+)\s*h(?:rs?|ours?)?/i, '$1hr')
    .replace(/(\d+)\s*m(?:ins?|inutes?)?/i, '$1min');
}

export function extractClassesFromRake(rake?: string): string[] {
  if (!rake) return [];
  const tokens = rake.toUpperCase().split(/[\s,;-]+/);
  const found = new Set<string>();
  for (const t of tokens) {
    if (/^H[A]?\d+$/.test(t)) found.add('1A');
    else if (/^A\d+$/.test(t)) found.add('2A');
    else if (/^B\d+$/.test(t)) found.add('3A');
    else if (/^M\d+$/.test(t)) found.add('3E');
    else if (/^S\d+$/.test(t)) found.add('SL');
    else if (/^EC\d*$/.test(t)) found.add('EC');
    else if (/^C\d+$/.test(t)) found.add('CC');
    else if (/^D\d+$/.test(t)) found.add('2S');
    else if (t === 'GEN' || t === 'GS' || t === 'UR') found.add('GEN');
  }
  const order = ['1A', '2A', '3A', '3E', 'EC', 'CC', 'SL', '2S', 'GEN'];
  return order.filter((c) => found.has(c));
}

export async function fetchTrainFacts(trainNumber: string): Promise<TrainFactsResponse | null> {
  const cleanTrain = trainNumber.trim();
  if (!isValidTrainNumber(cleanTrain)) return null;
  try {
    const response = await fetchWithTimeout(
      `${LOKO_BASE_URL}/api/v1/train/${encodeURIComponent(cleanTrain)}/facts`,
      { method: 'GET' },
      9000
    );
    const data = await parseLokoResponse<TrainFactsResponse>(response);
    if (!data || !data.train_no) return null;
    return data;
  } catch {
    return null;
  }
}

const QUOTA_LABELS: Record<string, string> = {
  GN: 'General Quota',
  TQ: 'Tatkal Quota',
  PT: 'Premium Tatkal',
  LD: 'Ladies Quota',
  SS: 'Senior Citizen / Lower Berth',
  DF: 'Defence Quota',
  DP: 'Duty Pass',
  HO: 'High Official Quota',
  FT: 'Foreign Tourist',
  PH: 'Divyangjan / PWD',
  HP: 'Divyangjan / PWD',
  PQ: 'Pooled Quota',
  RL: 'Remote Location',
  YU: 'Yuva Quota',
};

const CLASS_LABELS: Record<string, string> = {
  '1A': 'AC First Class',
  '2A': 'AC 2 Tier',
  '3A': 'AC 3 Tier',
  '3E': 'AC 3 Economy',
  EC: 'Executive Chair Car',
  EA: 'Executive Anubhuti',
  CC: 'AC Chair Car',
  SL: 'Sleeper Class',
  '2S': 'Second Sitting',
  FC: 'First Class',
  GEN: 'General / Unreserved',
  UR: 'Unreserved',
};

const BERTH_LABELS: Record<string, string> = {
  LB: 'Lower Berth',
  MB: 'Middle Berth',
  UB: 'Upper Berth',
  SL: 'Side Lower',
  SU: 'Side Upper',
  SM: 'Side Middle',
  WS: 'Window Side',
  CP: 'Coupe',
  CB: 'Cabin',
  NC: 'No Choice',
};

export function describeQuota(code?: string): string {
  if (!code) return '—';
  const upper = code.trim().toUpperCase();
  const label = QUOTA_LABELS[upper];
  return label ? `${upper} · ${label}` : upper;
}

export function describeTravelClass(code?: string): string {
  if (!code) return '—';
  const upper = code.trim().toUpperCase();
  const label = CLASS_LABELS[upper];
  return label ? `${upper} · ${label}` : upper;
}

export function describeBerthType(code?: string): string {
  if (!code) return '—';
  const upper = code.trim().toUpperCase();
  return BERTH_LABELS[upper] || code;
}
