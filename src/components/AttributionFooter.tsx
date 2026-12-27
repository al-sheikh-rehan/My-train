export function AttributionFooter() {
  return (
    <footer className="mt-10 border-t border-[#D8DFE8] bg-transparent pb-16">
      <div className="mx-auto flex max-w-5xl flex-col gap-1.5 px-4 py-5 text-xs text-[#526071] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://loko.devh.in"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#1560BD] underline decoration-[#CBD5E1] underline-offset-4 hover:decoration-[#1560BD]"
          >
            Train data by Loko
          </a>
          <span aria-hidden="true">·</span>
          <span>Live status cached 1 min</span>
          <span aria-hidden="true">·</span>
          <span>PNR cached 5 min</span>
        </div>
        <p className="text-[#64748B]">
          Independent tracker, not affiliated with IRCTC, CRIS, or Indian Railways.
        </p>
      </div>
    </footer>
  );
}
