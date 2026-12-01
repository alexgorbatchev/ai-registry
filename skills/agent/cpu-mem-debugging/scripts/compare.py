#!/usr/bin/env python3
"""Interleaved A/B and multi-candidate CPU/memory comparator.

Source: ai-registry cpu-mem-debugging/scripts/compare.py
Dependencies: Python 3.9+ stdlib + sibling measure.py.
"""

from __future__ import annotations

import argparse
import json
import shlex
import signal
import statistics
import sys
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import measure


def parse_candidate_spec(raw: str) -> tuple[str, list[str]]:
    """Parse 'NAME=COMMAND ARGS...' into (name, argv)."""
    if "=" not in raw:
        raise measure.MeasurementError(f"--candidate expects NAME=COMMAND, got {raw!r}")
    name, cmd_str = raw.split("=", 1)
    name = name.strip()
    if not name:
        raise measure.MeasurementError(f"--candidate name cannot be empty: {raw!r}")
    try:
        cmd = shlex.split(cmd_str)
    except ValueError as exc:
        raise measure.MeasurementError(
            f"invalid shell quoting in --candidate {name!r}: {exc}"
        ) from exc
    if not cmd:
        raise measure.MeasurementError(f"--candidate command cannot be empty: {raw!r}")
    return name, cmd


def build_schedule(
    names: list[str], repeats: int, order: str = "mirrored"
) -> list[str]:
    """Build interleaved execution schedule across candidate names."""
    if repeats < 1:
        raise measure.MeasurementError("--repeats must be >= 1")
    schedule: list[str] = []
    for round_idx in range(repeats):
        if order == "mirrored" and round_idx % 2 == 1:
            schedule.extend(reversed(names))
        else:
            schedule.extend(names)
    return schedule


def _stats(values: list[float | int]) -> dict[str, float] | None:
    if not values:
        return None
    nums = [float(v) for v in values]
    return {
        "min": min(nums),
        "median": float(statistics.median(nums)),
        "max": max(nums),
    }


def _extract_memmap_medians(
    reports: list[dict[str, Any]],
) -> tuple[dict[str, float], dict[tuple[str, str], float]]:
    mm_reports = [rep["memmap"] for rep in reports if rep.get("memmap")]
    if not mm_reports:
        return {}, {}
    all_cats: set[str] = set()
    all_maps: set[tuple[str, str]] = set()
    for mm in mm_reports:
        all_cats.update((mm.get("categories") or {}).keys())
        for entry in mm.get("top_mappings") or []:
            all_maps.add((entry["name"], entry.get("category", "")))

    cat_med: dict[str, float] = {}
    for cat in all_cats:
        vals = [
            int(((mm.get("categories") or {}).get(cat) or {}).get("rss_bytes", 0))
            for mm in mm_reports
        ]
        cat_med[cat] = float(statistics.median(vals))

    map_med: dict[tuple[str, str], float] = {}
    for key in all_maps:
        vals = []
        for mm in mm_reports:
            found = 0
            for entry in mm.get("top_mappings") or []:
                if (entry["name"], entry.get("category", "")) == key:
                    found += int(entry.get("rss_bytes", 0))
            vals.append(found)
        map_med[key] = float(statistics.median(vals))
    return cat_med, map_med


def diff_memmaps(
    base_reports: list[dict[str, Any]],
    cand_reports: list[dict[str, Any]],
    top_n: int = 10,
) -> dict[str, Any] | None:
    base_cats, base_maps = _extract_memmap_medians(base_reports)
    cand_cats, cand_maps = _extract_memmap_medians(cand_reports)
    if not base_cats and not cand_cats:
        return None

    cat_diffs: list[dict[str, Any]] = []
    for cat in sorted(set(base_cats) | set(cand_cats)):
        b = base_cats.get(cat, 0.0)
        c = cand_cats.get(cat, 0.0)
        cat_diffs.append(
            {
                "category": cat,
                "baseline_bytes": round(b),
                "candidate_bytes": round(c),
                "delta_bytes": round(c - b),
            }
        )
    cat_diffs.sort(key=lambda item: -abs(item["delta_bytes"]))

    map_diffs: list[dict[str, Any]] = []
    for name, cat in set(base_maps) | set(cand_maps):
        b = base_maps.get((name, cat), 0.0)
        c = cand_maps.get((name, cat), 0.0)
        delta = round(c - b)
        if delta == 0:
            continue
        map_diffs.append(
            {
                "name": name,
                "category": cat,
                "baseline_bytes": round(b),
                "candidate_bytes": round(c),
                "delta_bytes": delta,
            }
        )
    map_diffs.sort(key=lambda item: (-abs(item["delta_bytes"]), item["name"]))
    return {
        "categories": cat_diffs,
        "top_mapping_deltas": map_diffs[:top_n],
    }


def summarize_comparison(
    candidate_order: list[str],
    runs: list[dict[str, Any]],
    baseline: str,
    schedule_order: str,
    repeats: int,
) -> dict[str, Any]:
    by_name: dict[str, list[dict[str, Any]]] = {name: [] for name in candidate_order}
    for run in runs:
        by_name[run["candidate"]].append(run["report"])

    summaries: dict[str, dict[str, Any]] = {}
    for name in candidate_order:
        reps = by_name[name]
        cpu_vals = [r["cpu"]["total_pct"] for r in reps]
        rss_vals = [r["memory"]["peak_rss_bytes"] for r in reps]
        growth_vals = [r["memory"]["rss_growth_bytes"] for r in reps]
        pss_vals = [
            r["memory"]["peak_pss_bytes"]
            for r in reps
            if r["memory"].get("peak_pss_bytes") is not None
        ]
        fp_vals = [
            r["memory"]["peak_footprint_bytes"]
            for r in reps
            if r["memory"].get("peak_footprint_bytes") is not None
        ]
        summaries[name] = {
            "runs": len(reps),
            "cpu_pct": _stats(cpu_vals),
            "peak_rss_bytes": _stats(rss_vals),
            "peak_pss_bytes": _stats(pss_vals),
            "peak_footprint_bytes": _stats(fp_vals),
            "rss_growth_bytes": _stats(growth_vals),
        }

    base_summary = summaries[baseline]
    base_reports = by_name[baseline]
    deltas: dict[str, dict[str, Any]] = {}
    for name in candidate_order:
        if name == baseline:
            continue
        cand_summary = summaries[name]
        entry: dict[str, Any] = {}
        for metric in (
            "cpu_pct",
            "peak_rss_bytes",
            "peak_pss_bytes",
            "peak_footprint_bytes",
            "rss_growth_bytes",
        ):
            b_stat = base_summary.get(metric)
            c_stat = cand_summary.get(metric)
            if b_stat is None or c_stat is None:
                continue
            diff = c_stat["median"] - b_stat["median"]
            pct = (diff / b_stat["median"] * 100.0) if b_stat["median"] != 0 else None
            entry[metric] = {
                "baseline_median": b_stat["median"],
                "candidate_median": c_stat["median"],
                "delta": round(diff, 3),
                "delta_pct": round(pct, 2) if pct is not None else None,
            }
        mm_diff = diff_memmaps(base_reports, by_name[name])
        if mm_diff is not None:
            entry["memmap_diff"] = mm_diff
        deltas[name] = entry

    return {
        "baseline": baseline,
        "order": schedule_order,
        "repeats": repeats,
        "candidates": candidate_order,
        "runs": runs,
        "summary": summaries,
        "deltas_vs_baseline": deltas,
    }


def _fmt_range_bytes(stat: dict[str, float] | None) -> str:
    if stat is None:
        return "n/a"
    return (
        f"med {measure.format_bytes(stat['median'])} "
        f"[{measure.format_bytes(stat['min'])} .. {measure.format_bytes(stat['max'])}]"
    )


def _fmt_range_pct(stat: dict[str, float] | None) -> str:
    if stat is None:
        return "n/a"
    return f"med {stat['median']:.2f}% [{stat['min']:.2f}% .. {stat['max']:.2f}%]"


def format_human_comparison(result: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append(
        f"Comparison (baseline={result['baseline']}, order={result['order']}, "
        f"repeats={result['repeats']}):"
    )
    lines.append("Individual runs (execution order):")
    for run in result["runs"]:
        rep = run["report"]
        mem = rep["memory"]
        extra = ""
        if mem.get("peak_pss_bytes") is not None:
            extra = f"  PSS {measure.format_bytes(mem['peak_pss_bytes'])}"
        elif mem.get("peak_footprint_bytes") is not None:
            extra = f"  footprint {measure.format_bytes(mem['peak_footprint_bytes'])}"
        lines.append(
            f"  #{run['index']:<2} {run['candidate']:<18} "
            f"CPU {rep['cpu']['total_pct']:6.2f}%  "
            f"RSS {measure.format_bytes(mem['peak_rss_bytes'])}{extra}  "
            f"growth {measure.format_bytes(mem['rss_growth_bytes'])}"
        )

    lines.append("Summary (min / median / max):")
    for name in result["candidates"]:
        s = result["summary"][name]
        lines.append(f"  {name}:")
        lines.append(f"    CPU:      {_fmt_range_pct(s['cpu_pct'])}")
        lines.append(f"    Peak RSS: {_fmt_range_bytes(s['peak_rss_bytes'])}")
        if s.get("peak_pss_bytes") is not None:
            lines.append(f"    Peak PSS: {_fmt_range_bytes(s['peak_pss_bytes'])}")
        if s.get("peak_footprint_bytes") is not None:
            lines.append(
                f"    Footprint: {_fmt_range_bytes(s['peak_footprint_bytes'])}"
            )
        lines.append(f"    Growth:   {_fmt_range_bytes(s['rss_growth_bytes'])}")

    deltas = result.get("deltas_vs_baseline") or {}
    for name, delta in deltas.items():
        lines.append(f"Delta ({name} vs {result['baseline']}):")
        if "cpu_pct" in delta:
            d = delta["cpu_pct"]
            pct = f" ({d['delta_pct']:+.1f}%)" if d["delta_pct"] is not None else ""
            lines.append(f"  CPU:      {d['delta']:+.2f} pp{pct}")
        for key, label in (
            ("peak_rss_bytes", "Peak RSS"),
            ("peak_pss_bytes", "Peak PSS"),
            ("peak_footprint_bytes", "Footprint"),
            ("rss_growth_bytes", "Growth"),
        ):
            if key in delta:
                d = delta[key]
                pct = f" ({d['delta_pct']:+.1f}%)" if d["delta_pct"] is not None else ""
                lines.append(f"  {label:<9} {measure.format_bytes(d['delta'])}{pct}")
        mm = delta.get("memmap_diff")
        if mm:
            lines.append("  Memory category deltas:")
            for cat in mm["categories"]:
                if cat["delta_bytes"] == 0:
                    continue
                lines.append(
                    f"    {cat['category']:<14} {measure.format_bytes(cat['delta_bytes'])} "
                    f"({measure.format_bytes(cat['baseline_bytes'])} -> "
                    f"{measure.format_bytes(cat['candidate_bytes'])})"
                )
            if mm["top_mapping_deltas"]:
                lines.append("  Top mapping deltas:")
                for item in mm["top_mapping_deltas"]:
                    lines.append(
                        f"    {item['name']:<32} {measure.format_bytes(item['delta_bytes'])}"
                    )

    return "\n".join(lines)


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Run interleaved A/B or N-way CPU/memory comparisons.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Example:\n"
            "  compare.py --candidate before='./bin-old' --candidate after='./bin-new' "
            "--repeats 2 --warmup 15 --duration 20 --memmap\n"
        ),
    )
    parser.add_argument(
        "--candidate",
        action="append",
        required=True,
        metavar="NAME=COMMAND",
        help="Candidate binary/command to compare (pass at least twice).",
    )
    parser.add_argument(
        "--baseline",
        default=None,
        help="Candidate name used as baseline for deltas (default: first candidate).",
    )
    parser.add_argument(
        "--repeats",
        type=int,
        default=2,
        help="Runs per candidate (default: 2).",
    )
    parser.add_argument(
        "--order",
        choices=("mirrored", "alternating"),
        default="mirrored",
        help="Interleaving order: mirrored (A,B,B,A) or alternating (A,B,A,B).",
    )
    measure.add_common_measure_args(parser)
    parser.add_argument(
        "--json", action="store_true", help="Emit JSON report to stdout."
    )
    parser.add_argument(
        "--output", default=None, help="Also write JSON report to this file."
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    def _handle_sig(signum: int, _frame: Any) -> None:
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)

    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        candidates: dict[str, list[str]] = {}
        candidate_order: list[str] = []
        for raw in args.candidate:
            name, cmd = parse_candidate_spec(raw)
            if name in candidates:
                raise measure.MeasurementError(f"duplicate candidate name: {name!r}")
            candidates[name] = cmd
            candidate_order.append(name)
        if len(candidate_order) < 2:
            raise measure.MeasurementError("pass at least two --candidate entries")
        baseline = args.baseline or candidate_order[0]
        if baseline not in candidates:
            raise measure.MeasurementError(f"--baseline {baseline!r} not in candidates")

        schedule = build_schedule(candidate_order, args.repeats, args.order)
        runs: list[dict[str, Any]] = []
        for idx, name in enumerate(schedule, start=1):
            cfg = measure.MeasureConfig(
                command=candidates[name],
                mode=args.mode,
                cols=args.cols,
                rows=args.rows,
                screen=args.screen,
                display=args.display,
                isolate_env=args.isolate_env,
                isolate_home=args.isolate_home,
                cwd=args.cwd,
                env=args.env,
                unset_env=args.unset_env,
                ready_cmd=args.ready_cmd,
                ready_window=args.ready_window,
                ready_timeout=args.ready_timeout,
                warmup=args.warmup,
                duration=args.duration,
                interval=args.interval,
                include_children=args.include_children,
                memmap=args.memmap,
                top_maps=args.top_maps,
                top_threads=args.top_threads,
            )
            report, _ = measure.measure_target(cfg)
            runs.append({"index": idx, "candidate": name, "report": report})

        result = summarize_comparison(
            candidate_order=candidate_order,
            runs=runs,
            baseline=baseline,
            schedule_order=args.order,
            repeats=args.repeats,
        )
    except measure.MeasurementError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        print(format_human_comparison(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
