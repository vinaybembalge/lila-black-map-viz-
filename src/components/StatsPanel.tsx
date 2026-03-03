import type { MatchSummary } from "../types";

interface StatsPanelProps {
  match: MatchSummary | null;
}

export function StatsPanel({ match }: StatsPanelProps): JSX.Element {
  if (!match) {
    return (
      <section className="panel">
        <h2>Match Stats</h2>
        <p className="muted">No match selected.</p>
      </section>
    );
  }

  const totalDeaths = match.stats.total_deaths;
  const deathsToBots = match.stats.deaths_to_bots;
  const botDominanceRatio = totalDeaths > 0 ? deathsToBots / totalDeaths : 0;

  return (
    <section className="panel stats-panel">
      <h2>Match Stats</h2>
      <div className="stats-grid">
        <div>
          <span className="stat-label">Humans</span>
          <strong>{match.human_count}</strong>
        </div>
        <div>
          <span className="stat-label">Bots</span>
          <strong>{match.bot_count}</strong>
        </div>
        <div>
          <span className="stat-label">Kills</span>
          <strong>{match.stats.total_kills}</strong>
        </div>
        <div>
          <span className="stat-label">Deaths</span>
          <strong>{match.stats.total_deaths}</strong>
        </div>
        <div>
          <span className="stat-label">Storm Deaths</span>
          <strong>{match.stats.storm_deaths}</strong>
        </div>
        <div>
          <span className="stat-label">Loot</span>
          <strong>{match.stats.loot}</strong>
        </div>
        <div>
          <span className="stat-label">Rows</span>
          <strong>{match.row_count}</strong>
        </div>
      </div>

      <div className="dominance">
        <div className="dominance-header">
          <span>Are bots too dominant?</span>
          <strong>{(botDominanceRatio * 100).toFixed(1)}%</strong>
        </div>
        <div className="dominance-bar">
          <div className="dominance-fill" style={{ width: `${(botDominanceRatio * 100).toFixed(1)}%` }} />
        </div>
        <p className="muted">
          Deaths to bots / total deaths = {deathsToBots} / {totalDeaths}
        </p>
      </div>
    </section>
  );
}
