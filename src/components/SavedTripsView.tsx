import { ArrowRight, Bookmark, Clock, Trash2 } from 'lucide-react';
import { formatReadableIsoDate } from '../lib/lokoApi';
import { RecentPnrSearch, RecentTrainSearch, SavedTrainItem } from '../types/railway';

interface SavedTripsViewProps {
  savedTrains: SavedTrainItem[];
  recentTrains: RecentTrainSearch[];
  recentPnrs: RecentPnrSearch[];
  onOpenTrain: (trainNumber: string, date: string) => void;
  onOpenPnr: (pnr: string) => void;
  onRemoveSavedTrain: (trainNumber: string, date: string) => void;
  onRemoveRecentTrain: (trainNumber: string, date: string) => void;
  onRemoveRecentPnr: (pnr: string) => void;
  onClearHistory: () => void;
}

export function SavedTripsView({
  savedTrains,
  recentTrains,
  recentPnrs,
  onOpenTrain,
  onOpenPnr,
  onRemoveSavedTrain,
  onRemoveRecentTrain,
  onRemoveRecentPnr,
  onClearHistory,
}: SavedTripsViewProps) {
  const hasHistory = recentTrains.length > 0 || recentPnrs.length > 0;
  const isEmpty = savedTrains.length === 0 && !hasHistory;

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1
            className="text-[clamp(1.85rem,3.5vw,2.6rem)] font-bold tracking-tight text-[#0F172A] leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Saved Trips & History
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
            Bookmarked trains and recent lookups stored locally on this device for quick access.
          </p>
        </div>

        {hasHistory && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#334155] transition-colors hover:border-[#FCA5A5] hover:text-[#B91C1C] cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear Recent History
          </button>
        )}
      </section>

      {isEmpty && (
        <section className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
          <Bookmark className="mx-auto h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-[#0F172A]">No saved trips yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#526071]">
            Search for a live train status or PNR to build your quick-access list here.
          </p>
        </section>
      )}

      {/* Bookmarked Trains */}
      {savedTrains.length > 0 && (
        <section className="rounded-xl border border-[#E2E6EC] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E6EC] px-6 py-4">
            <h2 className="text-base font-semibold text-[#0F172A]">Bookmarked Trains</h2>
            <span className="text-xs text-[#64748B] tabular-nums">{savedTrains.length}</span>
          </div>
          <ul className="divide-y divide-[#F1F5F9]">
            {savedTrains.map((item) => (
              <li
                key={`${item.trainNumber}-${item.date}`}
                className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-[#F8FAFC] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenTrain(item.trainNumber, item.date)}
                  className="flex flex-1 flex-col gap-0.5 text-left cursor-pointer min-w-0"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-sm font-semibold text-[#1560BD] tabular-nums">
                      {item.trainNumber}
                    </span>
                    <span className="font-semibold text-[#0F172A] truncate">
                      {item.trainName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#526071]">
                    <span>Start {formatReadableIsoDate(item.date)}</span>
                    {item.source && item.destination && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          {item.source}
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          {item.destination}
                        </span>
                      </>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveSavedTrain(item.trainNumber, item.date)}
                  aria-label={`Remove saved train ${item.trainNumber}`}
                  className="rounded-lg p-2 text-[#64748B] hover:bg-[#FEE2E2] hover:text-[#B91C1C] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Recent Train Lookups */}
      {recentTrains.length > 0 && (
        <section className="rounded-xl border border-[#E2E6EC] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E6EC] px-6 py-4">
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-[#0F172A]">
              <Clock className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              Recent Train Lookups
            </h2>
            <span className="text-xs text-[#64748B] tabular-nums">{recentTrains.length}</span>
          </div>
          <ul className="divide-y divide-[#F1F5F9]">
            {recentTrains.map((item) => (
              <li
                key={`${item.trainNumber}-${item.date}`}
                className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-[#F8FAFC] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenTrain(item.trainNumber, item.date)}
                  className="flex flex-1 flex-wrap items-baseline justify-between gap-2 text-left cursor-pointer min-w-0"
                >
                  <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                    <span className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                      {item.trainNumber}
                    </span>
                    <span className="text-sm text-[#334155] truncate">
                      {item.trainName || 'Train'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#64748B] whitespace-nowrap">
                    {item.source && item.destination && (
                      <span className="font-mono">
                        {item.source} → {item.destination}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatReadableIsoDate(item.date)}</span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveRecentTrain(item.trainNumber, item.date)}
                  aria-label={`Remove recent train ${item.trainNumber}`}
                  className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#FEE2E2] hover:text-[#B91C1C] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Recent PNR Lookups */}
      {recentPnrs.length > 0 && (
        <section className="rounded-xl border border-[#E2E6EC] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E6EC] px-6 py-4">
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-[#0F172A]">
              <Clock className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              Recent PNR Lookups
            </h2>
            <span className="text-xs text-[#64748B] tabular-nums">{recentPnrs.length}</span>
          </div>
          <ul className="divide-y divide-[#F1F5F9]">
            {recentPnrs.map((item) => (
              <li
                key={item.pnr}
                className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-[#F8FAFC] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenPnr(item.pnr)}
                  className="flex flex-1 flex-wrap items-baseline justify-between gap-2 text-left cursor-pointer min-w-0"
                >
                  <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                    <span className="font-mono text-sm font-semibold tracking-wide text-[#0F172A] tabular-nums">
                      {item.pnr}
                    </span>
                    {item.trainNumber && (
                      <span className="text-sm text-[#334155] truncate">
                        {item.trainNumber} {item.trainName || ''}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#64748B] whitespace-nowrap">
                    {item.boardingCode && item.destinationCode && (
                      <span className="font-mono">
                        {item.boardingCode} → {item.destinationCode}
                      </span>
                    )}
                    {item.doj && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.doj}</span>
                      </>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveRecentPnr(item.pnr)}
                  aria-label={`Remove recent PNR ${item.pnr}`}
                  className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#FEE2E2] hover:text-[#B91C1C] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
