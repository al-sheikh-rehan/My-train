export interface PlatformInfo {
  platform_number?: string;
  percentage?: string;
}

export interface TrainScheduleStop {
  station_code: string;
  station_name?: string;
  sno?: number;
  gtfs_sno?: number;
  stops?: boolean;
  departed?: boolean;
  distance?: number;
  lat?: number;
  lng?: number;
  platform?: string;
  platform_info?: PlatformInfo[];
  sch_arrival_date?: string;
  sch_arrival_time?: string;
  sch_arrival_tm?: number;
  actual_arrival_date?: string;
  actual_arrival_time?: string;
  actual_arrival_tm?: number;
  delay_in_arrival?: number;
  sch_departure_date?: string;
  sch_departure_time?: string;
  sch_departure_tm?: number;
  actual_departure_date?: string;
  actual_departure_time?: string;
  actual_departure_tm?: number;
  delay_in_departure?: number;
  updated_at?: string;
}

export type RunningStatusCode = 'running' | 'end' | 'not_started' | 'cancelled' | string;

export interface LiveTrainStatusResponse {
  train_number?: string;
  train_name?: string;
  train_type?: string;
  source_station?: string;
  destination_station?: string;
  start_date?: string;
  distance?: number;
  curStn?: string;
  delay?: number;
  departed?: boolean;
  departedCurStn?: boolean;
  eta?: boolean;
  lat?: number;
  lng?: number;
  lastUpdated?: string;
  lastUpdateIsoDate?: string;
  running_status?: RunningStatusCode;
  'running status'?: RunningStatusCode;
  days_schedule?: TrainScheduleStop[];
  cancelled_info?: unknown;
  rescheduled_info?: unknown;
  error?: string;
  message?: string;
}

export interface PnrStationInfo {
  code?: string;
  name?: string;
  departure_time?: string;
  arrival_time?: string;
  platform?: string;
  date?: string;
}

export interface PnrPassenger {
  number?: number;
  booking_status?: string;
  current_status?: string;
  coach?: string;
  berth?: string;
  berth_type?: string;
  booking_coach?: string;
  booking_berth?: string;
  booking_berth_type?: string;
  current_coach?: string;
  current_berth?: string;
  current_berth_type?: string;
  nationality?: string;
  quota?: string;
}

export interface PnrDetailsResponse {
  pnr?: string;
  train_number?: string;
  train_name?: string;
  doj?: string;
  quota?: string;
  class?: string;
  chart_prepared?: boolean;
  chart_status?: string;
  chart_prepared_time?: string;
  booking_date?: string;
  fare?: number | string;
  booking_fare?: number | string;
  ticket_fare?: number | string;
  boarding_point?: string;
  reservation_upto?: string;
  distance?: number | string;
  duration?: string;
  train_status?: string;
  boarding_station?: PnrStationInfo;
  destination_station?: PnrStationInfo;
  passenger_count?: number;
  passengers?: PnrPassenger[];
  error?: string;
  message?: string;
  [key: string]: unknown;
}

export interface TrainFactsResponse {
  train_no?: string;
  train_name?: string;
  type?: string;
  return_train?: string;
  runs_on?: string;
  next_run?: string;
  distance_km?: number;
  duration_min?: number;
  halts?: number;
  average_kmh?: number;
  average_moving_kmh?: number;
  classes?: string[];
  coach_count?: Record<string, number>;
  from?: { code?: string; name?: string };
  to?: { code?: string; name?: string };
  reverses_at?: string[];
  longest_halt?: { station?: string; min?: number };
}

export interface TrainSearchSuggestion {
  trainNumber: string;
  trainName: string;
}

export interface SavedTrainItem {
  trainNumber: string;
  trainName: string;
  date: string;
  source?: string;
  destination?: string;
  savedAt: string;
}

export interface RecentTrainSearch {
  trainNumber: string;
  trainName?: string;
  date: string;
  source?: string;
  destination?: string;
  searchedAt: string;
}

export interface RecentPnrSearch {
  pnr: string;
  trainNumber?: string;
  trainName?: string;
  doj?: string;
  boardingCode?: string;
  destinationCode?: string;
  searchedAt: string;
}

export interface StationSuggestion {
  code: string;
  name: string;
}

export interface StationBoardTrain {
  train_no: string;
  train_name?: string;
  run_date?: string;
  from?: string;
  from_name?: string;
  to?: string;
  to_name?: string;
  call?: string;
  arrives_at?: string;
  departs_at?: string;
  halt_min?: number;
  platform?: string;
  status?: string;
  delay_min?: number;
  typical_delay_min?: number;
  last_seen_at?: string;
  last_seen_time?: string;
  classes?: string[];
  notice?: string;
  previous_station?: string;
  next_station?: string;
}

export interface StationBoardResponse {
  count?: number;
  found?: number;
  from?: string;
  to?: string;
  station?: {
    code?: string;
    name?: string;
    lat?: number;
    lng?: number;
  };
  trains?: StationBoardTrain[];
  error?: string;
  message?: string;
}

export interface ScheduleStation {
  code: string;
  name?: string;
  arr_time?: string;
  dep_time?: string;
  halt_min?: number;
  distance_km?: number;
  day?: number;
  platform?: string;
  lat?: number;
  lng?: number;
  type?: number;
  non_stop_count?: number;
  is_stop?: boolean;
}

export interface TrainScheduleResponse {
  train_number?: string;
  train_name?: string;
  from_stn?: string;
  to_stn?: string;
  running_days?: string;
  stations?: ScheduleStation[];
  error?: string;
  message?: string;
}

export interface PunctualityStats {
  runs?: number;
  on_time_pct?: number;
  mean_min?: number;
  median_min?: number;
  p90_min?: number;
  worst_min?: number;
}

export interface PunctualityBucket extends PunctualityStats {
  label?: string;
}

export interface TrainPunctualityResponse {
  train_no?: string;
  train_name?: string;
  days?: number;
  runs?: number;
  cancelled?: number;
  at_destination?: PunctualityStats;
  by_weekday?: PunctualityBucket[];
  by_month?: PunctualityBucket[];
  last_arrivals_min?: number[];
  error?: string;
  message?: string;
}

export interface GeoJsonFeature {
  type: 'Feature';
  geometry: {
    type: 'LineString' | 'MultiLineString' | 'Point' | string;
    coordinates: unknown;
  };
  properties?: Record<string, unknown>;
}

export interface TrainRouteGeoJson {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export interface LiveMapTrain {
  trainNo: string;
  typeId: number;
  dayOffset: number;
  lat: number;
  lng: number;
  bearing: number;
  delayMins: number;
  departed: number;
  isLive: number;
  curStn: string;
  curKm: number;
  nextStn: string;
  nextKm: number;
  speed: number;
}

export interface LiveMapMeta {
  running?: number;
  live?: number;
  estimated?: number;
  total?: number;
  timestamp?: string;
}

export interface LiveMapResponse {
  trains: LiveMapTrain[];
  meta?: LiveMapMeta;
}

export interface RouteSearchTrain {
  number: string;
  name?: string;
  off_name?: string;
  local_name?: string;
  hindi_name?: string;
  return_number?: string;
  rake?: string;
  pantry?: number;
  pantry_note?: string;
  departure_days?: number;
  classes_offered?: number;
  from_code?: string;
  from_name?: string;
  to_code?: string;
  to_name?: string;
  dep_time?: string;
  arr_time?: string;
  duration?: string;
  distance_km?: number;
  runs_today?: boolean;
  from_stop?: {
    stn_code?: string;
    stn_name?: string;
    platform?: string;
    day_num?: number;
    halt_min?: number;
    km?: number;
  };
  to_stop?: {
    stn_code?: string;
    stn_name?: string;
    platform?: string;
    day_num?: number;
    halt_min?: number;
    km?: number;
  };
}

export interface RouteSearchResponse {
  count?: number;
  date?: string;
  from?: string;
  to?: string;
  trains?: RouteSearchTrain[];
  error?: string;
  message?: string;
}

export type ActiveTab =
  | 'spot'
  | 'results'
  | 'live'
  | 'station'
  | 'schedule'
  | 'map'
  | 'pnr'
  | 'saved';

export class LokoApiError extends Error {
  code: 'BLOCKED' | 'RATE_LIMIT' | 'NOT_FOUND' | 'VALIDATION' | 'NETWORK' | 'API';
  unblockUrl?: string;

  constructor(
    message: string,
    code: 'BLOCKED' | 'RATE_LIMIT' | 'NOT_FOUND' | 'VALIDATION' | 'NETWORK' | 'API',
    unblockUrl?: string
  ) {
    super(message);
    this.name = 'LokoApiError';
    this.code = code;
    this.unblockUrl = unblockUrl;
  }
}
