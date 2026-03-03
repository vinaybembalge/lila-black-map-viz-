import { formatTimeOffset } from "../utils/time";

interface TimelineProps {
  timeStart: number;
  timeEnd: number;
  currentTime: number;
  playing: boolean;
  onTimeChange: (ts: number) => void;
  onPlayToggle: () => void;
}

export function Timeline(props: TimelineProps): JSX.Element {
  const { timeStart, timeEnd, currentTime, playing, onTimeChange, onPlayToggle } = props;
  const safeEnd = Math.max(timeStart, timeEnd);
  const progress =
    safeEnd === timeStart ? 100 : ((currentTime - timeStart) / Math.max(1, safeEnd - timeStart)) * 100;

  return (
    <section className="panel timeline-panel">
      <div className="timeline-row">
        <button className="button" onClick={onPlayToggle}>
          {playing ? "Pause" : "Play"}
        </button>

        <span className="timeline-progress">{Math.max(0, Math.min(100, progress)).toFixed(1)}%</span>
      </div>

      <input
        type="range"
        min={timeStart}
        max={safeEnd}
        value={currentTime}
        onChange={(event) => onTimeChange(Number(event.target.value))}
        className="slider"
      />

      <div className="timeline-labels">
        <span>{formatTimeOffset(timeStart, timeStart)}</span>
        <span>{formatTimeOffset(currentTime, timeStart)}</span>
        <span>{formatTimeOffset(safeEnd, timeStart)}</span>
      </div>
    </section>
  );
}
