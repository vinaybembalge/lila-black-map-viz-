import { useEffect, useMemo, useRef } from "react";
import type { MouseEvent } from "react";
import { EVENT_COLORS, MINIMAP_SIZE } from "../mapConfig";
import type { HeatmapData, HeatmapLayer, HoveredMarker, MatchData, MatchEntity, MatchPoint } from "../types";
import { worldToPixel } from "../utils/coords";

interface MapViewProps {
  minimapSrc: string;
  matchData: MatchData | null;
  heatmapData: HeatmapData | null;
  heatmapLayer: HeatmapLayer;
  currentTs: number;
  minVisits: number;
  onHoverMarker: (marker: HoveredMarker | null) => void;
}

interface MarkerHit {
  x: number;
  y: number;
  userId: string;
  isBot: boolean;
  point: MatchPoint;
}

const POSITION_EVENTS = new Set(["Position", "BotPosition"]);

function getPointPixel(point: MatchPoint, mapId: string): { x: number; y: number } | null {
  if (typeof point.px === "number" && typeof point.py === "number") {
    return { x: point.px, y: point.py };
  }
  const converted = worldToPixel(point.x, point.z, mapId);
  if (!converted) {
    return null;
  }
  return { x: converted.px, y: converted.py };
}

function eventMarkerColor(eventName: string): string {
  return EVENT_COLORS[eventName] ?? "#ffffff";
}

function heatColor(layer: HeatmapLayer, intensity: number): string {
  const alpha = Math.min(0.8, Math.max(0.08, intensity * 0.8));
  if (layer === "traffic") {
    return `rgba(246, 156, 72, ${alpha})`;
  }
  if (layer === "kills") {
    return `rgba(214, 40, 40, ${alpha})`;
  }
  if (layer === "deaths") {
    return `rgba(75, 104, 224, ${alpha})`;
  }
  if (layer === "storm_deaths") {
    return `rgba(32, 164, 243, ${alpha})`;
  }
  return "rgba(0, 0, 0, 0)";
}

function drawEventMarker(ctx: CanvasRenderingContext2D, x: number, y: number, eventName: string): void {
  const size = 5;
  const color = eventMarkerColor(eventName);

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
  ctx.lineWidth = 1;

  if (eventName === "Kill" || eventName === "BotKill") {
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x - size, y + size);
    ctx.lineTo(x + size, y + size);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (eventName === "Killed" || eventName === "BotKilled") {
    ctx.beginPath();
    ctx.moveTo(x - size, y - size);
    ctx.lineTo(x + size, y + size);
    ctx.moveTo(x + size, y - size);
    ctx.lineTo(x - size, y + size);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (eventName === "KilledByStorm") {
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (eventName === "Loot") {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(x - 3, y - 3, 6, 6);
  }

  ctx.restore();
}

function drawEntityPath(ctx: CanvasRenderingContext2D, entity: MatchEntity, mapId: string, currentTs: number): void {
  const pathPoints = entity.points.filter((point) => point.ts <= currentTs && POSITION_EVENTS.has(point.event));
  if (pathPoints.length < 2) {
    return;
  }

  ctx.save();
  ctx.beginPath();
  let started = false;

  for (const point of pathPoints) {
    const pixel = getPointPixel(point, mapId);
    if (!pixel) {
      continue;
    }
    if (!started) {
      ctx.moveTo(pixel.x, pixel.y);
      started = true;
    } else {
      ctx.lineTo(pixel.x, pixel.y);
    }
  }

  if (!started) {
    ctx.restore();
    return;
  }

  ctx.strokeStyle = entity.is_bot ? "rgba(255, 127, 17, 0.75)" : "rgba(49, 117, 214, 0.8)";
  ctx.lineWidth = 1.6;
  if (entity.is_bot) {
    ctx.setLineDash([7, 4]);
  } else {
    ctx.setLineDash([]);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHeatmapLayer(
  ctx: CanvasRenderingContext2D,
  heatmapData: HeatmapData,
  heatmapLayer: HeatmapLayer,
): void {
  if (heatmapLayer === "none") {
    return;
  }

  const values = heatmapData.layers[heatmapLayer];
  const maxValue = Math.max(heatmapData.max[heatmapLayer], 1);
  const cellWidth = MINIMAP_SIZE / heatmapData.width;
  const cellHeight = MINIMAP_SIZE / heatmapData.height;

  for (let y = 0; y < heatmapData.height; y += 1) {
    for (let x = 0; x < heatmapData.width; x += 1) {
      const index = y * heatmapData.width + x;
      const count = values[index] ?? 0;
      if (count <= 0) {
        continue;
      }
      const intensity = Math.min(1, count / maxValue);
      ctx.fillStyle = heatColor(heatmapLayer, intensity);
      ctx.fillRect(x * cellWidth, y * cellHeight, Math.ceil(cellWidth), Math.ceil(cellHeight));
    }
  }
}

function drawIgnoredTraffic(
  ctx: CanvasRenderingContext2D,
  heatmapData: HeatmapData,
  minVisits: number,
): void {
  if (minVisits <= 0) {
    return;
  }

  const values = heatmapData.layers.traffic;
  const cellWidth = MINIMAP_SIZE / heatmapData.width;
  const cellHeight = MINIMAP_SIZE / heatmapData.height;

  ctx.save();
  ctx.fillStyle = "rgba(90, 90, 90, 0.28)";
  for (let y = 0; y < heatmapData.height; y += 1) {
    for (let x = 0; x < heatmapData.width; x += 1) {
      const index = y * heatmapData.width + x;
      const count = values[index] ?? 0;
      if (count < minVisits) {
        ctx.fillRect(x * cellWidth, y * cellHeight, Math.ceil(cellWidth), Math.ceil(cellHeight));
      }
    }
  }
  ctx.restore();
}

export function MapView(props: MapViewProps): JSX.Element {
  const { minimapSrc, matchData, heatmapData, heatmapLayer, currentTs, minVisits, onHoverMarker } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const markersRef = useRef<MarkerHit[]>([]);

  const drawableEntities = useMemo(() => matchData?.entities ?? [], [matchData]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    markersRef.current = [];

    if (!matchData) {
      return;
    }

    if (heatmapData) {
      drawHeatmapLayer(ctx, heatmapData, heatmapLayer);
      drawIgnoredTraffic(ctx, heatmapData, minVisits);
    }

    for (const entity of drawableEntities) {
      drawEntityPath(ctx, entity, matchData.map_id, currentTs);
    }

    for (const entity of drawableEntities) {
      for (const point of entity.points) {
        if (point.ts > currentTs || POSITION_EVENTS.has(point.event)) {
          continue;
        }
        const pixel = getPointPixel(point, matchData.map_id);
        if (!pixel) {
          continue;
        }
        drawEventMarker(ctx, pixel.x, pixel.y, point.event);
        markersRef.current.push({
          x: pixel.x,
          y: pixel.y,
          userId: entity.user_id,
          isBot: entity.is_bot,
          point,
        });
      }
    }
  }, [currentTs, drawableEntities, heatmapData, heatmapLayer, matchData, minVisits]);

  const handleMouseMove = (event: MouseEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * MINIMAP_SIZE;
    const y = ((event.clientY - rect.top) / rect.height) * MINIMAP_SIZE;

    let bestMarker: MarkerHit | null = null;
    let bestDistance = 64;

    for (const marker of markersRef.current) {
      const dx = marker.x - x;
      const dy = marker.y - y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestMarker = marker;
      }
    }

    if (!bestMarker) {
      onHoverMarker(null);
      return;
    }

    onHoverMarker({
      clientX: event.clientX,
      clientY: event.clientY,
      markerX: bestMarker.x,
      markerY: bestMarker.y,
      userId: bestMarker.userId,
      isBot: bestMarker.isBot,
      point: bestMarker.point,
    });
  };

  const handleMouseLeave = (): void => {
    onHoverMarker(null);
  };

  return (
    <section className="panel map-panel">
      <div className="map-shell">
        <img className="minimap-image" src={minimapSrc} alt={`${matchData?.map_id ?? "Map"} minimap`} />
        <canvas
          ref={canvasRef}
          className="map-canvas"
          width={MINIMAP_SIZE}
          height={MINIMAP_SIZE}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        />
      </div>
    </section>
  );
}
