import type { DaySummary, IndexMap, MatchSummary } from "../types";

interface FiltersProps {
  maps: IndexMap[];
  days: DaySummary[];
  matches: MatchSummary[];
  selectedMapId: string;
  selectedDayId: string;
  selectedMatchId: string;
  onMapChange: (mapId: string) => void;
  onDayChange: (dayId: string) => void;
  onMatchChange: (matchId: string) => void;
}

export function Filters(props: FiltersProps): JSX.Element {
  const {
    maps,
    days,
    matches,
    selectedMapId,
    selectedDayId,
    selectedMatchId,
    onMapChange,
    onDayChange,
    onMatchChange,
  } = props;

  return (
    <section className="panel filters-panel">
      <div className="filters-grid">
        <label className="field">
          <span>Map</span>
          <select value={selectedMapId} onChange={(event) => onMapChange(event.target.value)}>
            {maps.map((map) => (
              <option key={map.id} value={map.id}>
                {map.id}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Date</span>
          <select value={selectedDayId} onChange={(event) => onDayChange(event.target.value)}>
            {days.map((day) => (
              <option key={day.day_id} value={day.day_id}>
                {day.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Match</span>
          <select value={selectedMatchId} onChange={(event) => onMatchChange(event.target.value)}>
            {matches.map((match) => (
              <option key={match.match_id} value={match.match_id}>
                {match.match_id.slice(0, 8)}... ({match.file_count} files)
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
