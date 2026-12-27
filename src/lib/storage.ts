import { RecentPnrSearch, RecentTrainSearch, SavedTrainItem } from '../types/railway';

const KEYS = {
  SAVED_TRAINS: 'railpulse_saved_trains_v1',
  RECENT_TRAINS: 'railpulse_recent_trains_v1',
  RECENT_PNRS: 'railpulse_recent_pnrs_v1',
};

const MAX_RECENT = 8;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedTrains(): SavedTrainItem[] {
  const list = readJson<SavedTrainItem[]>(KEYS.SAVED_TRAINS, []);
  return Array.isArray(list) ? list : [];
}

export function toggleSavedTrain(item: Omit<SavedTrainItem, 'savedAt'>): {
  saved: boolean;
  items: SavedTrainItem[];
} {
  const existing = loadSavedTrains();
  const idx = existing.findIndex(
    (t) => t.trainNumber === item.trainNumber && t.date === item.date
  );
  if (idx >= 0) {
    const next = existing.filter((_, i) => i !== idx);
    writeJson(KEYS.SAVED_TRAINS, next);
    return { saved: false, items: next };
  }
  const next: SavedTrainItem[] = [
    { ...item, savedAt: new Date().toISOString() },
    ...existing,
  ].slice(0, 20);
  writeJson(KEYS.SAVED_TRAINS, next);
  return { saved: true, items: next };
}

export function removeSavedTrain(trainNumber: string, date: string): SavedTrainItem[] {
  const next = loadSavedTrains().filter(
    (t) => !(t.trainNumber === trainNumber && t.date === date)
  );
  writeJson(KEYS.SAVED_TRAINS, next);
  return next;
}

export function loadRecentTrains(): RecentTrainSearch[] {
  const list = readJson<RecentTrainSearch[]>(KEYS.RECENT_TRAINS, []);
  return Array.isArray(list) ? list : [];
}

export function recordRecentTrain(entry: Omit<RecentTrainSearch, 'searchedAt'>): RecentTrainSearch[] {
  const existing = loadRecentTrains().filter(
    (t) => !(t.trainNumber === entry.trainNumber && t.date === entry.date)
  );
  const next: RecentTrainSearch[] = [
    { ...entry, searchedAt: new Date().toISOString() },
    ...existing,
  ].slice(0, MAX_RECENT);
  writeJson(KEYS.RECENT_TRAINS, next);
  return next;
}

export function removeRecentTrain(trainNumber: string, date: string): RecentTrainSearch[] {
  const next = loadRecentTrains().filter(
    (t) => !(t.trainNumber === trainNumber && t.date === date)
  );
  writeJson(KEYS.RECENT_TRAINS, next);
  return next;
}

export function loadRecentPnrs(): RecentPnrSearch[] {
  const list = readJson<RecentPnrSearch[]>(KEYS.RECENT_PNRS, []);
  return Array.isArray(list) ? list : [];
}

export function recordRecentPnr(entry: Omit<RecentPnrSearch, 'searchedAt'>): RecentPnrSearch[] {
  const existing = loadRecentPnrs().filter((p) => p.pnr !== entry.pnr);
  const next: RecentPnrSearch[] = [
    { ...entry, searchedAt: new Date().toISOString() },
    ...existing,
  ].slice(0, MAX_RECENT);
  writeJson(KEYS.RECENT_PNRS, next);
  return next;
}

export function removeRecentPnr(pnr: string): RecentPnrSearch[] {
  const next = loadRecentPnrs().filter((p) => p.pnr !== pnr);
  writeJson(KEYS.RECENT_PNRS, next);
  return next;
}

export function clearAllHistory(): void {
  writeJson(KEYS.RECENT_TRAINS, []);
  writeJson(KEYS.RECENT_PNRS, []);
}
