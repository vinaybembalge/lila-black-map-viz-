import { EVENT_LABELS } from "../mapConfig";
import type { HoveredMarker } from "../types";
import { formatTimeOffset } from "../utils/time";

interface EventTooltipProps {
  marker: HoveredMarker | null;
  matchStartTs: number;
}

export function EventTooltip({ marker, matchStartTs }: EventTooltipProps): JSX.Element | null {
  if (!marker) {
    return null;
  }

  const label = EVENT_LABELS[marker.point.event] ?? marker.point.event;
  const top = marker.clientY + 14;
  const left = marker.clientX + 14;

  return (
    <div className="event-tooltip" style={{ top, left }}>
      <div className="tooltip-title">{label}</div>
      <div className="tooltip-row">
        <span>Time</span>
        <strong>{formatTimeOffset(marker.point.ts, matchStartTs)}</strong>
      </div>
      <div className="tooltip-row">
        <span>Player</span>
        <strong>{marker.userId}</strong>
      </div>
      <div className="tooltip-row">
        <span>Type</span>
        <strong>{marker.isBot ? "Bot" : "Human"}</strong>
      </div>
    </div>
  );
}
