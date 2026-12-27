/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AttributionFooter } from './components/AttributionFooter';
import { LiveMapView } from './components/LiveMapView';
import { LiveStatusView } from './components/LiveStatusView';
import { PnrStatusView } from './components/PnrStatusView';
import { SavedTripsView } from './components/SavedTripsView';
import { ScheduleView } from './components/ScheduleView';
import { SearchResultsView } from './components/SearchResultsView';
import { SpotHomeView } from './components/SpotHomeView';
import { StationBoardView } from './components/StationBoardView';
import { TopBar } from './components/TopBar';
import { getTodayIstIsoDate, searchTrains } from './lib/lokoApi';
import {
  clearAllHistory,
  loadRecentPnrs,
  loadRecentTrains,
  loadSavedTrains,
  recordRecentPnr,
  recordRecentTrain,
  removeRecentPnr,
  removeRecentTrain,
  removeSavedTrain,
  toggleSavedTrain,
} from './lib/storage';
import {
  ActiveTab,
  RecentPnrSearch,
  RecentTrainSearch,
  RouteSearchResponse,
  SavedTrainItem,
  StationSuggestion,
} from './types/railway';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('spot');
  const [savedTrains, setSavedTrains] = useState<SavedTrainItem[]>([]);
  const [recentTrains, setRecentTrains] = useState<RecentTrainSearch[]>([]);
  const [recentPnrs, setRecentPnrs] = useState<RecentPnrSearch[]>([]);

  const [routeSearchState, setRouteSearchState] = useState<{
    result: RouteSearchResponse;
    from: StationSuggestion;
    to: StationSuggestion;
  } | null>(null);

  const [trainHandoff, setTrainHandoff] = useState({
    trainNumber: '12841',
    date: getTodayIstIsoDate(),
    key: 0,
  });

  const [stationHandoff, setStationHandoff] = useState({
    code: 'NDLS',
    key: 0,
  });

  const [scheduleHandoff, setScheduleHandoff] = useState({
    trainNumber: '12841',
    key: 0,
  });

  const [mapHandoff, setMapHandoff] = useState({
    trainNumber: '12841',
    date: getTodayIstIsoDate(),
    key: 0,
  });

  const [pnrHandoff, setPnrHandoff] = useState({
    pnr: '',
    key: 0,
  });

  useEffect(() => {
    setSavedTrains(loadSavedTrains());
    setRecentTrains(loadRecentTrains());
    setRecentPnrs(loadRecentPnrs());
  }, []);

  const handleToggleSaveTrain = (item: Omit<SavedTrainItem, 'savedAt'>) => {
    const result = toggleSavedTrain(item);
    setSavedTrains(result.items);
  };

  const handleRecordRecentTrain = (entry: Omit<RecentTrainSearch, 'searchedAt'>) => {
    setRecentTrains(recordRecentTrain(entry));
  };

  const handleRecordRecentPnr = (entry: Omit<RecentPnrSearch, 'searchedAt'>) => {
    setRecentPnrs(recordRecentPnr(entry));
  };

  const handleOpenTrain = (trainNumber: string, date: string) => {
    setTrainHandoff((prev) => ({
      trainNumber,
      date: date || getTodayIstIsoDate(),
      key: prev.key + 1,
    }));
    setActiveTab('live');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenStationBoard = (stationCode: string) => {
    setStationHandoff((prev) => ({
      code: stationCode.toUpperCase(),
      key: prev.key + 1,
    }));
    setActiveTab('station');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSchedule = (trainNumber: string) => {
    setScheduleHandoff((prev) => ({
      trainNumber,
      key: prev.key + 1,
    }));
    setActiveTab('schedule');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenMap = (trainNumber: string, date?: string) => {
    setMapHandoff((prev) => ({
      trainNumber,
      date: date || getTodayIstIsoDate(),
      key: prev.key + 1,
    }));
    setActiveTab('map');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPnr = (pnr: string) => {
    setPnrHandoff((prev) => ({
      pnr,
      key: prev.key + 1,
    }));
    setActiveTab('pnr');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRouteResultsFound = (
    result: RouteSearchResponse,
    from: StationSuggestion,
    to: StationSuggestion
  ) => {
    setRouteSearchState({ result, from, to });
    setActiveTab('results');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleVoiceResult = async (transcript: string) => {
    const digits = transcript.replace(/\s+/g, '').match(/\d{4,5}/);
    if (digits) {
      handleOpenTrain(digits[0], getTodayIstIsoDate());
      return;
    }
    try {
      const matches = await searchTrains(transcript);
      if (matches.length > 0) {
        handleOpenTrain(matches[0].trainNumber, getTodayIstIsoDate());
        return;
      }
    } catch {
      // Fallback to Spot home
    }
    setActiveTab('spot');
  };

  // Dedicated full-screen Search Results view matching the reference screenshot
  if (activeTab === 'results' && routeSearchState) {
    return (
      <SearchResultsView
        routeResult={routeSearchState.result}
        fromStation={routeSearchState.from}
        toStation={routeSearchState.to}
        onBack={() => setActiveTab('spot')}
        onTrackLiveTrain={handleOpenTrain}
        onOpenSchedule={handleOpenSchedule}
        onViewRouteMap={handleOpenMap}
        onOpenPnr={() => setActiveTab('pnr')}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#E9EDF2] text-[#1A222D]">
      <TopBar
        activeTab={activeTab}
        savedCount={savedTrains.length}
        onSelectTab={setActiveTab}
        onVoiceResult={handleVoiceResult}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-4 sm:px-6 sm:py-6">
        <div className={activeTab === 'spot' ? 'block' : 'hidden'}>
          <SpotHomeView
            recentTrains={recentTrains}
            onTrackLiveTrain={handleOpenTrain}
            onOpenStationBoard={handleOpenStationBoard}
            onOpenSchedule={handleOpenSchedule}
            onRouteResultsFound={handleRouteResultsFound}
            onClearRecent={() => {
              clearAllHistory();
              setRecentTrains([]);
              setRecentPnrs([]);
            }}
          />
        </div>

        <div className={activeTab === 'live' ? 'block' : 'hidden'}>
          <LiveStatusView
            initialTrainNumber={trainHandoff.trainNumber}
            initialDate={trainHandoff.date}
            initialAutoFetchKey={trainHandoff.key}
            savedTrains={savedTrains}
            onToggleSave={handleToggleSaveTrain}
            onRecordRecent={handleRecordRecentTrain}
            onViewRouteMap={handleOpenMap}
            onViewSchedule={handleOpenSchedule}
          />
        </div>

        <div className={activeTab === 'station' ? 'block' : 'hidden'}>
          <StationBoardView
            initialStationCode={stationHandoff.code}
            initialAutoFetchKey={stationHandoff.key}
            onTrackLiveTrain={handleOpenTrain}
          />
        </div>

        <div className={activeTab === 'schedule' ? 'block' : 'hidden'}>
          <ScheduleView
            initialTrainNumber={scheduleHandoff.trainNumber}
            initialAutoFetchKey={scheduleHandoff.key}
            onTrackLiveTrain={handleOpenTrain}
            onViewRouteMap={(trainNumber) => handleOpenMap(trainNumber)}
          />
        </div>

        <div className={activeTab === 'map' ? 'block' : 'hidden'}>
          <LiveMapView
            initialTrainNumber={mapHandoff.trainNumber}
            initialDate={mapHandoff.date}
            initialAutoFetchKey={mapHandoff.key}
            isVisible={activeTab === 'map'}
            onTrackLiveTrain={handleOpenTrain}
          />
        </div>

        <div className={activeTab === 'pnr' ? 'block' : 'hidden'}>
          <PnrStatusView
            initialPnr={pnrHandoff.pnr}
            initialAutoFetchKey={pnrHandoff.key}
            recentPnrs={recentPnrs}
            onTrackLiveTrain={handleOpenTrain}
            onOpenSchedule={handleOpenSchedule}
            onViewRouteMap={handleOpenMap}
            onRecordRecentPnr={handleRecordRecentPnr}
          />
        </div>

        {activeTab === 'saved' && (
          <SavedTripsView
            savedTrains={savedTrains}
            recentTrains={recentTrains}
            recentPnrs={recentPnrs}
            onOpenTrain={handleOpenTrain}
            onOpenPnr={handleOpenPnr}
            onRemoveSavedTrain={(trainNumber, date) =>
              setSavedTrains(removeSavedTrain(trainNumber, date))
            }
            onRemoveRecentTrain={(trainNumber, date) =>
              setRecentTrains(removeRecentTrain(trainNumber, date))
            }
            onRemoveRecentPnr={(pnr) => setRecentPnrs(removeRecentPnr(pnr))}
            onClearHistory={() => {
              clearAllHistory();
              setRecentTrains([]);
              setRecentPnrs([]);
            }}
          />
        )}
      </main>

      <AttributionFooter />
    </div>
  );
}
