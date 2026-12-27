import { useState } from 'react';
import {
  Bookmark,
  Building2,
  CalendarDays,
  Home,
  Map,
  Menu,
  Mic,
  Search,
  Ticket,
  Train,
  X,
} from 'lucide-react';
import { ActiveTab } from '../types/railway';

interface TopBarProps {
  activeTab: ActiveTab;
  savedCount: number;
  onSelectTab: (tab: ActiveTab) => void;
  onVoiceResult: (transcript: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function TopBar({ activeTab, savedCount, onSelectTab, onVoiceResult }: TopBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const headerTabs: { id: ActiveTab; label: string }[] = [
    { id: 'spot', label: 'Express' },
    { id: 'station', label: 'Station' },
    { id: 'schedule', label: 'Schedule' },
    { id: 'map', label: 'Live Map' },
  ];

  const drawerItems: { id: ActiveTab; label: string; icon: typeof Home }[] = [
    { id: 'spot', label: 'Spot / Find Trains', icon: Home },
    { id: 'live', label: 'Live Train Status', icon: Train },
    { id: 'station', label: 'Station Board', icon: Building2 },
    { id: 'schedule', label: 'Train Schedule', icon: CalendarDays },
    { id: 'map', label: 'Live Map', icon: Map },
    { id: 'pnr', label: 'PNR Status', icon: Ticket },
    {
      id: 'saved',
      label: savedCount > 0 ? `Saved & History (${savedCount})` : 'Saved & History',
      icon: Bookmark,
    },
  ];

  const handleVoiceSearch = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNote('Voice search is not supported in this browser.');
      window.setTimeout(() => setVoiceNote(null), 3000);
      return;
    }

    try {
      const rec = new Recognition();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setListening(true);
      setVoiceNote('Listening… say a train number or name');
      rec.onresult = (event) => {
        const text = event.results?.[0]?.[0]?.transcript?.trim();
        if (text) {
          setVoiceNote(null);
          onVoiceResult(text);
        }
      };
      rec.onerror = () => {
        setVoiceNote('Could not capture voice. Please try again.');
        window.setTimeout(() => setVoiceNote(null), 2600);
      };
      rec.onend = () => {
        setListening(false);
      };
      rec.start();
    } catch {
      setListening(false);
      setVoiceNote('Could not start voice search.');
      window.setTimeout(() => setVoiceNote(null), 2600);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#1560BD] text-white shadow-sm">
        <div className="mx-auto max-w-5xl px-3 sm:px-6">
          {/* Top Row: Menu · Title · Voice Search */}
          <div className="flex h-14 items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('spot')}
                className="truncate text-lg font-semibold tracking-tight text-white cursor-pointer whitespace-nowrap sm:text-xl"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                My train
              </button>
            </div>

            <button
              type="button"
              onClick={handleVoiceSearch}
              aria-label="Voice search train"
              title="Voice search train"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                listening ? 'bg-white text-[#1560BD]' : 'text-white hover:bg-white/15'
              }`}
            >
              <Mic className="h-5 w-5" />
            </button>
          </div>

          {/* Segmented Pill Strip inside Blue Header */}
          <div className="flex items-center gap-1 pb-3 pt-1 overflow-x-auto">
            {headerTabs.map((tab) => {
              const isActive =
                activeTab === tab.id || (tab.id === 'spot' && activeTab === 'live');
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`flex-1 min-w-[78px] rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-[#1560BD] shadow-sm'
                      : 'text-white/90 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {voiceNote && (
          <div className="bg-[#0F4F9E] px-4 py-1.5 text-center text-xs font-medium text-white">
            {voiceNote}
          </div>
        )}
      </header>

      {/* Slide-out Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-[#0F172A]/45 cursor-pointer"
          />
          <aside
            aria-label="Main menu"
            className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col bg-white shadow-xl"
          >
            <div className="flex items-center justify-between bg-[#1560BD] px-5 py-5 text-white">
              <div>
                <p
                  className="text-lg font-bold tracking-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  My train
                </p>
                <p className="text-xs text-white/80">Indian Railways Tracker</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto py-2">
              {drawerItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`flex w-full items-center gap-3.5 px-5 py-3.5 text-left text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#EBF2FA] text-[#1560BD] font-semibold'
                        : 'text-[#1F2937] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-[#E5E7EB] px-5 py-4 text-xs text-[#64748B]">
              <a
                href="https://loko.devh.in"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#1560BD] hover:underline"
              >
                Train data by Loko
              </a>
              <p className="mt-1">Not affiliated with IRCTC or Indian Railways.</p>
            </div>
          </aside>
        </div>
      )}

      {/* Bottom Action Bar matching the classic light-blue railway strip */}
      <nav
        aria-label="Quick actions"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#CBD9EA] bg-[#EBF2FA]"
      >
        <div className="mx-auto grid h-14 max-w-5xl grid-cols-3 divide-x divide-[#CBD9EA]">
          <button
            type="button"
            onClick={() => onSelectTab('pnr')}
            className={`flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer ${
              activeTab === 'pnr'
                ? 'bg-[#DCE8F7] text-[#0F4F9E]'
                : 'text-[#1560BD] hover:bg-[#E1ECFA]'
            }`}
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>PNR</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('live')}
            className={`flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer ${
              activeTab === 'live'
                ? 'bg-[#DCE8F7] text-[#0F4F9E]'
                : 'text-[#1560BD] hover:bg-[#E1ECFA]'
            }`}
          >
            <Train className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>LIVE</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('saved')}
            className={`flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer ${
              activeTab === 'saved'
                ? 'bg-[#DCE8F7] text-[#0F4F9E]'
                : 'text-[#1560BD] hover:bg-[#E1ECFA]'
            }`}
          >
            <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedCount > 0 ? `SAVED (${savedCount})` : 'SAVED'}</span>
          </button>
        </div>
      </nav>
    </>
  );
}
