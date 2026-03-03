from __future__ import annotations

import argparse
import json
import re
import shutil
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
import pyarrow.parquet as pq

MAP_CONFIG: dict[str, dict[str, Any]] = {
    "AmbroseValley": {
        "scale": 900.0,
        "origin_x": -370.0,
        "origin_z": -473.0,
        "minimap": "AmbroseValley_Minimap.png",
    },
    "GrandRift": {
        "scale": 581.0,
        "origin_x": -290.0,
        "origin_z": -290.0,
        "minimap": "GrandRift_Minimap.png",
    },
    "Lockdown": {
        "scale": 1000.0,
        "origin_x": -500.0,
        "origin_z": -500.0,
        "minimap": "Lockdown_Minimap.jpg",
    },
}

MONTH_NUMBERS = {
    "January": 1,
    "February": 2,
    "March": 3,
    "April": 4,
    "May": 5,
    "June": 6,
    "July": 7,
    "August": 8,
    "September": 9,
    "October": 10,
    "November": 11,
    "December": 12,
}

DAY_PATTERN = re.compile(r"^(January|February|March|April|May|June|July|August|September|October|November|December)_(\d{1,2})$")
NUMERIC_PATTERN = re.compile(r"^\d+$")

POSITION_EVENTS = {"Position", "BotPosition"}
KILL_EVENTS = {"Kill", "BotKill"}
DEATH_EVENTS = {"Killed", "BotKilled"}
STORM_DEATH_EVENT = "KilledByStorm"
LOOT_EVENT = "Loot"


@dataclass
class MatchAccumulator:
    match_id: str
    day_id: str
    date: str
    map_id: str
    entities: dict[str, dict[str, Any]] = field(default_factory=dict)
    participants: set[str] = field(default_factory=set)
    file_count: int = 0
    human_count: int = 0
    bot_count: int = 0
    time_start: int | None = None
    time_end: int | None = None
    total_rows: int = 0
    stats: dict[str, int] = field(
        default_factory=lambda: {
            "total_kills": 0,
            "total_deaths": 0,
            "storm_deaths": 0,
            "loot": 0,
            "bot_kills": 0,
            "deaths_to_bots": 0,
        }
    )
    heat_layers: dict[str, list[int]] = field(default_factory=dict)

    def ensure_heat_layers(self, grid_size: int) -> None:
        if self.heat_layers:
            return
        cell_count = grid_size * grid_size
        self.heat_layers = {
            "traffic": [0] * cell_count,
            "kills": [0] * cell_count,
            "deaths": [0] * cell_count,
            "storm_deaths": [0] * cell_count,
        }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build static JSON data + heatmaps from LILA BLACK parquet files."
    )
    parser.add_argument(
        "--input-root",
        type=Path,
        default=Path("."),
        help="Directory containing February_* folders and minimaps/.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("public/data"),
        help="Output directory for generated JSON files.",
    )
    parser.add_argument(
        "--grid-size",
        type=int,
        default=128,
        help="Heatmap grid size (grid_size x grid_size).",
    )
    parser.add_argument(
        "--no-heatmaps",
        action="store_true",
        help="Disable heatmap generation.",
    )
    parser.add_argument(
        "--no-copy-minimaps",
        action="store_true",
        help="Disable copying minimaps to public/minimaps.",
    )
    return parser.parse_args()


def parse_day_id(day_id: str) -> tuple[str, str]:
    match = DAY_PATTERN.match(day_id)
    if not match:
        return day_id, day_id

    month_name, day_number_text = match.groups()
    month = MONTH_NUMBERS[month_name]
    day = int(day_number_text)
    date_iso = f"2026-{month:02d}-{day:02d}"
    label = f"{month_name} {day}, 2026"
    return date_iso, label


def parse_filename(file_path: Path) -> tuple[str, str]:
    file_name = file_path.name
    suffix = ".nakama-0"
    if not file_name.endswith(suffix):
        raise ValueError(f"Unsupported file name: {file_name}")

    stem = file_name[: -len(suffix)]
    if "_" not in stem:
        raise ValueError(f"Missing separator in file name: {file_name}")

    user_id, match_id = stem.rsplit("_", 1)
    if not user_id or not match_id:
        raise ValueError(f"Invalid file name layout: {file_name}")
    return user_id, match_id


def normalize_match_id(raw_match_id: Any) -> str:
    text = str(raw_match_id)
    if text.endswith(".nakama-0"):
        return text[: -len(".nakama-0")]
    return text


def decode_event(raw_event: Any) -> str:
    if isinstance(raw_event, (bytes, bytearray)):
        return bytes(raw_event).decode("utf-8", errors="replace")
    return str(raw_event)


def is_bot_user(user_id: str) -> bool:
    return bool(NUMERIC_PATTERN.fullmatch(user_id))


def to_timestamp_ms(series: pd.Series) -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(series):
        return (series.astype("int64") // 1_000_000).astype("int64")
    return pd.to_numeric(series, errors="coerce").fillna(0).astype("int64")


def world_to_uv(map_id: str, x: float, z: float) -> tuple[float, float] | None:
    config = MAP_CONFIG.get(map_id)
    if config is None:
        return None
    u = (x - config["origin_x"]) / config["scale"]
    v = (z - config["origin_z"]) / config["scale"]
    return u, v


def world_to_pixel(map_id: str, x: float, z: float, image_size: int = 1024) -> tuple[float, float] | None:
    uv = world_to_uv(map_id, x, z)
    if uv is None:
        return None
    u, v = uv
    return u * image_size, (1.0 - v) * image_size


def world_to_grid_index(map_id: str, x: float, z: float, grid_size: int) -> int | None:
    uv = world_to_uv(map_id, x, z)
    if uv is None:
        return None
    u, v = uv
    gx = max(0, min(grid_size - 1, int(u * grid_size)))
    gy = max(0, min(grid_size - 1, int((1.0 - v) * grid_size)))
    return gy * grid_size + gx


def ensure_output_layout(output_dir: Path, include_heatmaps: bool) -> tuple[Path, Path]:
    matches_dir = output_dir / "matches"
    heatmaps_dir = output_dir / "heatmaps"

    output_dir.mkdir(parents=True, exist_ok=True)
    if matches_dir.exists():
        shutil.rmtree(matches_dir)
    matches_dir.mkdir(parents=True, exist_ok=True)

    if include_heatmaps:
        if heatmaps_dir.exists():
            shutil.rmtree(heatmaps_dir)
        heatmaps_dir.mkdir(parents=True, exist_ok=True)

    return matches_dir, heatmaps_dir


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))


def copy_minimaps(input_root: Path, output_dir: Path) -> None:
    source_dir = input_root / "minimaps"
    if not source_dir.exists():
        print(f"[warn] minimaps directory not found at {source_dir}")
        return

    public_root = output_dir.parent
    destination_dir = public_root / "minimaps"
    destination_dir.mkdir(parents=True, exist_ok=True)

    for config in MAP_CONFIG.values():
        minimap_name = config["minimap"]
        source_file = source_dir / minimap_name
        if source_file.exists():
            shutil.copy2(source_file, destination_dir / minimap_name)
        else:
            print(f"[warn] minimap not found: {source_file}")


def ingest_data(input_root: Path, grid_size: int, include_heatmaps: bool) -> tuple[dict[str, MatchAccumulator], int, int]:
    all_files = sorted(input_root.glob("February_*/*.nakama-0"))
    if not all_files:
        raise FileNotFoundError(f"No .nakama-0 files found under {input_root}")

    print(f"[info] ingesting {len(all_files)} parquet files")

    matches: dict[str, MatchAccumulator] = {}
    total_rows = 0
    skipped_files = 0

    for file_index, file_path in enumerate(all_files, start=1):
        try:
            user_id_from_name, match_id_from_name = parse_filename(file_path)
        except ValueError as exc:
            print(f"[warn] {exc}")
            skipped_files += 1
            continue

        try:
            table = pq.read_table(
                file_path,
                columns=["user_id", "match_id", "map_id", "x", "z", "ts", "event"],
            )
        except Exception as exc:
            print(f"[warn] failed reading {file_path.name}: {exc}")
            skipped_files += 1
            continue

        df = table.to_pandas()
        if df.empty:
            continue

        day_id = file_path.parent.name
        date_iso, _ = parse_day_id(day_id)

        raw_match_id = normalize_match_id(df["match_id"].iloc[0])
        match_id = raw_match_id or match_id_from_name
        map_id = str(df["map_id"].iloc[0])
        user_id = str(df["user_id"].iloc[0]) if "user_id" in df.columns else user_id_from_name

        match = matches.get(match_id)
        if match is None:
            match = MatchAccumulator(
                match_id=match_id,
                day_id=day_id,
                date=date_iso,
                map_id=map_id,
            )
            matches[match_id] = match

        if user_id not in match.entities:
            bot = is_bot_user(user_id)
            match.entities[user_id] = {
                "user_id": user_id,
                "is_bot": bot,
                "points": [],
            }
            if user_id not in match.participants:
                match.participants.add(user_id)
                if bot:
                    match.bot_count += 1
                else:
                    match.human_count += 1

        entity = match.entities[user_id]
        match.file_count += 1

        ts_values = to_timestamp_ms(df["ts"]).tolist()
        x_values = pd.to_numeric(df["x"], errors="coerce").fillna(0).tolist()
        z_values = pd.to_numeric(df["z"], errors="coerce").fillna(0).tolist()
        map_values = df["map_id"].astype(str).tolist()
        event_values = [decode_event(value) for value in df["event"].tolist()]

        if include_heatmaps:
            match.ensure_heat_layers(grid_size)

        for row_index, event_name in enumerate(event_values):
            ts_value = int(ts_values[row_index])
            x_value = float(x_values[row_index])
            z_value = float(z_values[row_index])
            row_map_id = map_values[row_index]

            point: dict[str, Any] = {
                "ts": ts_value,
                "x": round(x_value, 3),
                "z": round(z_value, 3),
                "event": event_name,
            }
            pixel = world_to_pixel(row_map_id, x_value, z_value)
            if pixel is not None:
                px, py = pixel
                point["px"] = round(px, 2)
                point["py"] = round(py, 2)

            entity["points"].append(point)
            match.total_rows += 1
            total_rows += 1

            if match.time_start is None or ts_value < match.time_start:
                match.time_start = ts_value
            if match.time_end is None or ts_value > match.time_end:
                match.time_end = ts_value

            if event_name in KILL_EVENTS:
                match.stats["total_kills"] += 1
            if event_name in DEATH_EVENTS or event_name == STORM_DEATH_EVENT:
                match.stats["total_deaths"] += 1
            if event_name == STORM_DEATH_EVENT:
                match.stats["storm_deaths"] += 1
            if event_name == LOOT_EVENT:
                match.stats["loot"] += 1
            if event_name == "BotKill":
                match.stats["bot_kills"] += 1
            if event_name == "BotKilled":
                match.stats["deaths_to_bots"] += 1

            if include_heatmaps:
                grid_index = world_to_grid_index(row_map_id, x_value, z_value, grid_size)
                if grid_index is None:
                    continue
                if event_name in POSITION_EVENTS:
                    match.heat_layers["traffic"][grid_index] += 1
                if event_name in KILL_EVENTS:
                    match.heat_layers["kills"][grid_index] += 1
                if event_name in DEATH_EVENTS:
                    match.heat_layers["deaths"][grid_index] += 1
                if event_name == STORM_DEATH_EVENT:
                    match.heat_layers["storm_deaths"][grid_index] += 1

        if file_index % 200 == 0:
            print(f"[info] processed {file_index}/{len(all_files)} files")

    print(f"[info] completed ingestion, skipped_files={skipped_files}, rows={total_rows}")
    return matches, len(all_files) - skipped_files, total_rows


def build_outputs(
    matches: dict[str, MatchAccumulator],
    output_dir: Path,
    grid_size: int,
    include_heatmaps: bool,
    total_files: int,
    total_rows: int,
) -> None:
    matches_dir, heatmaps_dir = ensure_output_layout(output_dir, include_heatmaps)

    index_matches: list[dict[str, Any]] = []
    day_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    map_heat_layers: dict[str, dict[str, list[int]]] = {}

    def ensure_map_layers(map_id: str) -> None:
        if map_id in map_heat_layers:
            return
        cell_count = grid_size * grid_size
        map_heat_layers[map_id] = {
            "traffic": [0] * cell_count,
            "kills": [0] * cell_count,
            "deaths": [0] * cell_count,
            "storm_deaths": [0] * cell_count,
        }

    def add_layer_counts(target_layers: dict[str, list[int]], source_layers: dict[str, list[int]]) -> None:
        for layer_name, target_cells in target_layers.items():
            source_cells = source_layers.get(layer_name)
            if source_cells is None:
                continue
            for cell_index, count in enumerate(source_cells):
                target_cells[cell_index] += count

    for match in matches.values():
        entities = list(match.entities.values())
        entities.sort(key=lambda item: item["user_id"])
        for entity in entities:
            entity["points"].sort(key=lambda point: point["ts"])

        time_start = int(match.time_start or 0)
        time_end = int(match.time_end or 0)
        duration_ms = max(0, time_end - time_start)

        match_payload = {
            "match_id": match.match_id,
            "day_id": match.day_id,
            "date": match.date,
            "map_id": match.map_id,
            "file_count": match.file_count,
            "human_count": match.human_count,
            "bot_count": match.bot_count,
            "time_start": time_start,
            "time_end": time_end,
            "duration_ms": duration_ms,
            "stats": match.stats,
            "entities": entities,
        }

        match_file = matches_dir / f"{match.match_id}.json"
        write_json(match_file, match_payload)

        heatmap_relative_path = ""
        if include_heatmaps:
            max_values = {
                layer: max(cells) if cells else 0
                for layer, cells in match.heat_layers.items()
            }
            heatmap_payload = {
                "match_id": match.match_id,
                "map_id": match.map_id,
                "width": grid_size,
                "height": grid_size,
                "layers": match.heat_layers,
                "max": max_values,
            }
            heatmap_file = heatmaps_dir / f"{match.match_id}.json"
            write_json(heatmap_file, heatmap_payload)
            heatmap_relative_path = f"data/heatmaps/{match.match_id}.json"

            ensure_map_layers(match.map_id)
            add_layer_counts(map_heat_layers[match.map_id], match.heat_layers)

        match_summary = {
            "date_id": match.day_id,
            "date": match.date,
            "map_id": match.map_id,
            "match_id": match.match_id,
            "file_count": match.file_count,
            "human_count": match.human_count,
            "bot_count": match.bot_count,
            "time_start": time_start,
            "time_end": time_end,
            "duration_ms": duration_ms,
            "stats": match.stats,
            "data_path": f"data/matches/{match.match_id}.json",
            "heatmap_path": heatmap_relative_path,
            "row_count": match.total_rows,
        }
        index_matches.append(match_summary)
        day_groups[match.day_id].append(match_summary)

    index_matches.sort(key=lambda item: (item["date"], item["map_id"], item["match_id"]))

    days = []
    for day_id, day_matches in sorted(day_groups.items(), key=lambda pair: pair[0]):
        date_iso, label = parse_day_id(day_id)
        day_summary = {
            "day_id": day_id,
            "date": date_iso,
            "label": label,
            "match_count": len(day_matches),
            "file_count": sum(match["file_count"] for match in day_matches),
            "human_count": sum(match["human_count"] for match in day_matches),
            "bot_count": sum(match["bot_count"] for match in day_matches),
            "stats": {
                "total_kills": sum(match["stats"]["total_kills"] for match in day_matches),
                "total_deaths": sum(match["stats"]["total_deaths"] for match in day_matches),
                "storm_deaths": sum(match["stats"]["storm_deaths"] for match in day_matches),
                "loot": sum(match["stats"]["loot"] for match in day_matches),
            },
        }
        days.append(day_summary)

    map_heatmap_paths: dict[str, str] = {}
    if include_heatmaps:
        maps_heat_dir = heatmaps_dir / "maps"
        maps_heat_dir.mkdir(parents=True, exist_ok=True)

        for map_id, layers in map_heat_layers.items():
            max_values = {
                layer: max(cells) if cells else 0
                for layer, cells in layers.items()
            }
            map_heatmap_payload = {
                "match_id": "all",
                "map_id": map_id,
                "scope": "map_all_matches",
                "width": grid_size,
                "height": grid_size,
                "layers": layers,
                "max": max_values,
            }
            map_heatmap_file = maps_heat_dir / f"{map_id}.json"
            write_json(map_heatmap_file, map_heatmap_payload)
            map_heatmap_paths[map_id] = f"data/heatmaps/maps/{map_id}.json"

    maps = []
    for map_id, config in MAP_CONFIG.items():
        maps.append(
            {
                "id": map_id,
                "scale": config["scale"],
                "origin_x": config["origin_x"],
                "origin_z": config["origin_z"],
                "minimap": config["minimap"],
                "heatmap_path": map_heatmap_paths.get(map_id, ""),
            }
        )

    total_humans = sum(match["human_count"] for match in index_matches)
    total_bots = sum(match["bot_count"] for match in index_matches)

    index_payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "day_count": len(days),
            "match_count": len(index_matches),
            "file_count": total_files,
            "human_count": total_humans,
            "bot_count": total_bots,
            "event_rows": total_rows,
        },
        "maps": maps,
        "days": days,
        "matches": index_matches,
    }

    write_json(output_dir / "index.json", index_payload)
    print(f"[info] wrote {len(index_matches)} match json files to {matches_dir}")
    if include_heatmaps:
        print(f"[info] wrote {len(map_heatmap_paths)} map aggregate heatmaps to {heatmaps_dir / 'maps'}")
    print(f"[info] wrote index to {output_dir / 'index.json'}")


def main() -> None:
    args = parse_args()
    input_root = args.input_root.resolve()
    output_dir = args.output.resolve()

    include_heatmaps = not args.no_heatmaps
    if args.grid_size < 16:
        raise ValueError("--grid-size must be at least 16")

    matches, total_files, total_rows = ingest_data(
        input_root=input_root,
        grid_size=args.grid_size,
        include_heatmaps=include_heatmaps,
    )

    build_outputs(
        matches=matches,
        output_dir=output_dir,
        grid_size=args.grid_size,
        include_heatmaps=include_heatmaps,
        total_files=total_files,
        total_rows=total_rows,
    )

    if not args.no_copy_minimaps:
        copy_minimaps(input_root=input_root, output_dir=output_dir)
        print(f"[info] minimaps copied to {output_dir.parent / 'minimaps'}")


if __name__ == "__main__":
    main()
