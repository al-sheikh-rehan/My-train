import { AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { LokoApiError } from '../types/railway';

interface ErrorBannerProps {
  error: LokoApiError | string;
  onRetry?: () => void;
}

export function ErrorBanner({ error, onRetry }: ErrorBannerProps) {
  const message = typeof error === 'string' ? error : error.message;
  const unblockUrl = typeof error === 'string' ? undefined : error.unblockUrl;
  const isBlocked = typeof error !== 'string' && error.code === 'BLOCKED';
  const isRateLimit = typeof error !== 'string' && error.code === 'RATE_LIMIT';

  const heading = isBlocked
    ? 'Request blocked by Loko'
    : isRateLimit
      ? 'Too many requests'
      : 'Unable to fetch details';

  return (
    <div
      role="alert"
      className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-5 text-[#7F1D1D]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#991B1B]">{heading}</p>
            <p className="text-sm leading-relaxed text-[#7F1D1D]">{message}</p>
            {unblockUrl && (
              <a
                href={unblockUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-[#991B1B] underline underline-offset-4 hover:text-[#7F1D1D]"
              >
                Request unblock on Loko
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3.5 py-2 text-sm font-medium text-[#991B1B] transition-colors hover:bg-[#FEE2E2] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Try Again
          </button>
        )}
      </div>
    </div>
  );
}
