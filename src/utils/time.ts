export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${millis.toString().padStart(3, "0")}`;
}

export function formatTimeOffset(ts: number, startTs: number): string {
  const safeOffset = Math.max(0, ts - startTs);
  return formatDuration(safeOffset);
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}
