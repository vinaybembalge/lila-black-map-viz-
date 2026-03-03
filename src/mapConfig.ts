import type { HeatmapLayer } from "./types";

export const MINIMAP_SIZE = 1024;

export interface FrontendMapConfig {
  scale: number;
  originX: number;
  originZ: number;
  minimap: string;
}

export const MAP_CONFIG: Record<string, FrontendMapConfig> = {
  AmbroseValley: {
    scale: 900,
    originX: -370,
    originZ: -473,
    minimap: "AmbroseValley_Minimap.png",
  },
  GrandRift: {
    scale: 581,
    originX: -290,
    originZ: -290,
    minimap: "GrandRift_Minimap.png",
  },
  Lockdown: {
    scale: 1000,
    originX: -500,
    originZ: -500,
    minimap: "Lockdown_Minimap.jpg",
  },
};

export const EVENT_COLORS: Record<string, string> = {
  Kill: "#d62828",
  Killed: "#2a4f8f",
  BotKill: "#ff7f11",
  BotKilled: "#7d4ec7",
  Loot: "#2a9d8f",
  KilledByStorm: "#20a4f3",
};

export const EVENT_LABELS: Record<string, string> = {
  Kill: "Kill",
  Killed: "Killed",
  BotKill: "Bot Kill",
  BotKilled: "Killed By Bot",
  Loot: "Loot",
  KilledByStorm: "Killed By Storm",
};

export const HEATMAP_LAYER_OPTIONS: Array<{ value: HeatmapLayer; label: string }> = [
  { value: "none", label: "None" },
  { value: "kills", label: "Kills" },
  { value: "deaths", label: "Deaths" },
];
