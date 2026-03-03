import { useEffect, useMemo, useState } from "react";
import { EventTooltip } from "./components/EventTooltip";
import { Filters } from "./components/Filters";
import { MapView } from "./components/MapView";
import { StatsPanel } from "./components/StatsPanel";
import { EVENT_COLORS, EVENT_LABELS, HEATMAP_LAYER_OPTIONS, MAP_CONFIG } from "./mapConfig";
import type { DaySummary, HeatmapData, HeatmapLayer, HoveredMarker, IndexData, MatchData, MatchSummary } from "./types";
import { formatDuration } from "./utils/time";
import "./App.css";

function pathWithLeadingSlash(path: string): string {
  if (!path) {
    return "";
  }
  if (path.startsWith("/")) {
    return path;
  }
  return `/${path}`;
}

export default function App(): JSX.Element {
  const [indexData, setIndexData] = useState<IndexData | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(true);
  const [indexError, setIndexError] = useState("");

  const [selectedMapId, setSelectedMapId] = useState("");
  const [selectedDayId, setSelectedDayId] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState("");

  const [matchData, setMatchData] = useState<MatchData | null>(null);
  const [heatmapData, setHeatmapData] = useState<HeatmapData | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [matchError, setMatchError] = useState("");

  const [currentTs, setCurrentTs] = useState(0);

  const [heatmapLayer, setHeatmapLayer] = useState<HeatmapLayer>("kills");
  const [minVisits, setMinVisits] = useState(0);
  const [hoveredMarker, setHoveredMarker] = useState<HoveredMarker | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadIndex(): Promise<void> {
      try {
        setLoadingIndex(true);
        const response = await fetch("/data/index.json", { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`Failed to load index.json (${response.status})`);
        }
        const payload = (await response.json()) as IndexData;
        if (!cancelled) {
          setIndexData(payload);
          setIndexError("");
        }
      } catch (error) {
        if (!cancelled && !(error instanceof DOMException && error.name === "AbortError")) {
          const message = error instanceof Error ? error.message : "Failed to load index data";
          setIndexError(message);
        }
      } finally {
        if (!cancelled) {
          setLoadingIndex(false);
        }
      }
    }

    void loadIndex();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!indexData || indexData.maps.length === 0) {
      return;
    }
    const exists = indexData.maps.some((map) => map.id === selectedMapId);
    if (!exists) {
      setSelectedMapId(indexData.maps[0].id);
    }
  }, [indexData, selectedMapId]);

  const matchesForMap = useMemo(() => {
    if (!indexData) {
      return [] as MatchSummary[];
    }
    return indexData.matches.filter((match) => match.map_id === selectedMapId);
  }, [indexData, selectedMapId]);

  const daysForMap = useMemo(() => {
    if (!indexData) {
      return [] as DaySummary[];
    }
    const dayIds = new Set(matchesForMap.map((match) => match.date_id));
    return indexData.days.filter((day) => dayIds.has(day.day_id));
  }, [indexData, matchesForMap]);

  useEffect(() => {
    if (daysForMap.length === 0) {
      if (selectedDayId) {
        setSelectedDayId("");
      }
      return;
    }
    const exists = daysForMap.some((day) => day.day_id === selectedDayId);
    if (!exists) {
      setSelectedDayId(daysForMap[0].day_id);
    }
  }, [daysForMap, selectedDayId]);

  const filteredMatches = useMemo(() => {
    return matchesForMap.filter((match) => match.date_id === selectedDayId);
  }, [matchesForMap, selectedDayId]);

  useEffect(() => {
    if (filteredMatches.length === 0) {
      if (selectedMatchId) {
        setSelectedMatchId("");
      }
      return;
    }
    const exists = filteredMatches.some((match) => match.match_id === selectedMatchId);
    if (!exists) {
      setSelectedMatchId(filteredMatches[0].match_id);
    }
  }, [filteredMatches, selectedMatchId]);

  const selectedMatchSummary = useMemo(() => {
    return filteredMatches.find((match) => match.match_id === selectedMatchId) ?? null;
  }, [filteredMatches, selectedMatchId]);

  useEffect(() => {
    if (!selectedMatchSummary) {
      setMatchData(null);
      setMatchError("");
      return;
    }
    const summary = selectedMatchSummary;

    let cancelled = false;
    const controller = new AbortController();

    async function loadMatchData(): Promise<void> {
      try {
        setLoadingMatch(true);
        setMatchError("");

        const matchResponse = await fetch(pathWithLeadingSlash(summary.data_path), {
          signal: controller.signal,
        });
        if (!matchResponse.ok) {
          throw new Error(`Failed to load ${summary.data_path}`);
        }
        const matchPayload = (await matchResponse.json()) as MatchData;

        if (!cancelled) {
          setMatchData(matchPayload);
          setCurrentTs(matchPayload.time_end);
          setHoveredMarker(null);
        }
      } catch (error) {
        if (!cancelled && !(error instanceof DOMException && error.name === "AbortError")) {
          const message = error instanceof Error ? error.message : "Failed to load match data";
          setMatchError(message);
          setMatchData(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingMatch(false);
        }
      }
    }

    void loadMatchData();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedMatchSummary]);

  useEffect(() => {
    if (!indexData || !selectedMapId) {
      setHeatmapData(null);
      return;
    }

    const mapItem = indexData.maps.find((map) => map.id === selectedMapId);
    const mapHeatmapPath = mapItem?.heatmap_path ?? "";
    if (!mapHeatmapPath) {
      setHeatmapData(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function loadMapHeatmap(): Promise<void> {
      try {
        const response = await fetch(pathWithLeadingSlash(mapHeatmapPath), {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Failed to load ${mapHeatmapPath}`);
        }
        const payload = (await response.json()) as HeatmapData;
        if (!cancelled) {
          setHeatmapData(payload);
        }
      } catch (error) {
        if (!cancelled && !(error instanceof DOMException && error.name === "AbortError")) {
          setHeatmapData(null);
        }
      }
    }

    void loadMapHeatmap();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [indexData, selectedMapId]);

  const minimapFilename = useMemo(() => {
    if (!selectedMapId) {
      return "";
    }
    const fromIndex = indexData?.maps.find((map) => map.id === selectedMapId)?.minimap;
    if (fromIndex) {
      return fromIndex;
    }
    return MAP_CONFIG[selectedMapId]?.minimap ?? "";
  }, [indexData, selectedMapId]);

  const minimapSrc = minimapFilename ? `/minimaps/${minimapFilename}` : "";
  const timelineStart = selectedMatchSummary?.time_start ?? 0;

  const maxMinVisits = Math.max(5, Math.min(100, heatmapData?.max.traffic ?? 30));

  return (
    <div className="app">
      {loadingIndex && <section className="panel">Loading index data...</section>}
      {indexError && <section className="panel error">{indexError}</section>}

      {indexData && (
        <>
          <main className="layout">
            <div className="left-column">
              <header className="hero panel">
                <h1>LILA BLACK - Player Event Visualization Tool</h1>
                <p>
                  Static map replay for Feb 10-14, 2026 data. Filter by map/day/match, inspect journey paths, event
                  markers, timeline playback, and heatmap overlays.
                </p>
                <p className="muted">
                  {indexData.summary.match_count} matches, {indexData.summary.file_count} files,{" "}
                  {indexData.summary.event_rows.toLocaleString()} event rows.
                </p>
              </header>

              <Filters
                maps={indexData.maps}
                days={daysForMap}
                matches={filteredMatches}
                selectedMapId={selectedMapId}
                selectedDayId={selectedDayId}
                selectedMatchId={selectedMatchId}
                onMapChange={(value) => {
                  setSelectedMapId(value);
                }}
                onDayChange={(value) => {
                  setSelectedDayId(value);
                }}
                onMatchChange={(value) => {
                  setSelectedMatchId(value);
                }}
              />

              <section className="panel control-panel">
                <div className="filters-grid">
                  <label className="field">
                    <span>Heatmap Layer</span>
                    <select
                      value={heatmapLayer}
                      onChange={(event) => setHeatmapLayer(event.target.value as HeatmapLayer)}
                    >
                      {HEATMAP_LAYER_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>Min visits ({minVisits})</span>
                    <input
                      className="slider"
                      type="range"
                      min={0}
                      max={maxMinVisits}
                      value={minVisits}
                      onChange={(event) => setMinVisits(Number(event.target.value))}
                    />
                  </label>
                </div>
              </section>
            </div>

            <div className="main-column">
              {loadingMatch && <section className="panel">Loading match data...</section>}
              {matchError && <section className="panel error">{matchError}</section>}

              {!loadingMatch && !matchError && matchData && minimapSrc && (
                <MapView
                  minimapSrc={minimapSrc}
                  matchData={matchData}
                  heatmapData={heatmapData}
                  heatmapLayer={heatmapLayer}
                  currentTs={currentTs}
                  minVisits={minVisits}
                  onHoverMarker={setHoveredMarker}
                />
              )}
            </div>

            <aside className="side-column">
              <StatsPanel match={selectedMatchSummary} />

              <section className="panel legend-panel">
                <h2>Legend</h2>
                <div className="legend-item">
                  <span className="line human-line" />
                  <span>Human path</span>
                </div>
                <div className="legend-item">
                  <span className="line bot-line" />
                  <span>Bot path</span>
                </div>
                {Object.keys(EVENT_LABELS).map((eventName) => (
                  <div key={eventName} className="legend-item">
                    <span className="dot" style={{ background: EVENT_COLORS[eventName] }} />
                    <span>{EVENT_LABELS[eventName]}</span>
                  </div>
                ))}
              </section>

              {selectedMatchSummary && (
                <section className="panel">
                  <h2>Selection</h2>
                  <p className="muted">{selectedMatchSummary.match_id}</p>
                  <p>
                    <strong>Map:</strong> {selectedMatchSummary.map_id}
                  </p>
                  <p>
                    <strong>Date:</strong> {selectedMatchSummary.date}
                  </p>
                  <p>
                    <strong>Duration:</strong> {formatDuration(selectedMatchSummary.duration_ms)}
                  </p>
                </section>
              )}
            </aside>
          </main>
        </>
      )}

      <EventTooltip marker={hoveredMarker} matchStartTs={timelineStart} />
    </div>
  );
}
