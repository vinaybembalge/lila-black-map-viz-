import { MAP_CONFIG, MINIMAP_SIZE } from "../mapConfig";

export interface PixelPoint {
  px: number;
  py: number;
}

export function worldToPixel(x: number, z: number, mapId: string): PixelPoint | null {
  const config = MAP_CONFIG[mapId];
  if (!config) {
    return null;
  }

  const u = (x - config.originX) / config.scale;
  const v = (z - config.originZ) / config.scale;
  return {
    px: u * MINIMAP_SIZE,
    py: (1 - v) * MINIMAP_SIZE,
  };
}
