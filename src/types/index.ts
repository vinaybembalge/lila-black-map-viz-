export type HeatmapLayer = "none" | "traffic" | "kills" | "deaths" | "storm_deaths";

export interface IndexMap {
  id: string;
  scale: number;
  origin_x: number;
  origin_z: number;
  minimap: string;
  heatmap_path: string;
}

export interface DaySummary {
  day_id: string;
  date: string;
  label: string;
  match_count: number;
  file_count: number;
  human_count: number;
  bot_count: number;
  stats: MatchStats;
}

export interface MatchStats {
  total_kills: number;
  total_deaths: number;
  storm_deaths: number;
  loot: number;
  bot_kills: number;
  deaths_to_bots: number;
}

export interface MatchSummary {
  date_id: string;
  date: string;
  map_id: string;
  match_id: string;
  file_count: number;
  human_count: number;
  bot_count: number;
  time_start: number;
  time_end: number;
  duration_ms: number;
  stats: MatchStats;
  data_path: string;
  heatmap_path: string;
  row_count: number;
}

export interface IndexData {
  generated_at: string;
  summary: {
    day_count: number;
    match_count: number;
    file_count: number;
    human_count: number;
    bot_count: number;
    event_rows: number;
  };
  maps: IndexMap[];
  days: DaySummary[];
  matches: MatchSummary[];
}

export interface MatchPoint {
  ts: number;
  x: number;
  z: number;
  event: string;
  px?: number;
  py?: number;
}

export interface MatchEntity {
  user_id: string;
  is_bot: boolean;
  points: MatchPoint[];
}

export interface MatchData {
  match_id: string;
  day_id: string;
  date: string;
  map_id: string;
  file_count: number;
  human_count: number;
  bot_count: number;
  time_start: number;
  time_end: number;
  duration_ms: number;
  stats: MatchStats;
  entities: MatchEntity[];
}

export interface HeatmapData {
  match_id: string;
  map_id: string;
  width: number;
  height: number;
  layers: {
    traffic: number[];
    kills: number[];
    deaths: number[];
    storm_deaths: number[];
  };
  max: {
    traffic: number;
    kills: number;
    deaths: number;
    storm_deaths: number;
  };
}

export interface HoveredMarker {
  clientX: number;
  clientY: number;
  markerX: number;
  markerY: number;
  userId: string;
  isBot: boolean;
  point: MatchPoint;
}
