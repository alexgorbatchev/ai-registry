#!/usr/bin/env python3
"""Historical CPU/memory regression sweep and automated git bisect runner.

Source: ai-registry cpu-mem-debugging/scripts/sweep.py
Dependencies: Python 3.9+ stdlib + sibling measure.py + git.

Always operates in an isolated detached git worktree so the caller's working
tree and uncommitted changes are never modified.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shlex
import shutil
import signal
import statistics
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import measure

METRICS = (
    "peak_rss_bytes",
    "end_rss_bytes",
    "rss_growth_bytes",
    "peak_pss_bytes",
    "peak_footprint_bytes",
    "cpu_pct",
)

FIRST_BAD_RE = re.compile(
    r"^([0-9a-f]{40})\s+is the first '?bad'? commit", re.MULTILINE
)
CANDIDATE_SHA_RE = re.compile(r"^\s*([0-9a-f]{40})\s*$", re.MULTILINE)


class FatalSweepError(measure.MeasurementError):
    """Non-skippable configuration or environment error (aborts git bisect with 128)."""


def _c_locale_env() -> dict[str, str]:
    env = dict(os.environ)
    env["LC_ALL"] = "C"
    return env


def build_out_dir(cache_dir: Path, sha: str, build_cmd: str | None) -> Path:
    """Return a cache directory keyed by both commit SHA and build command."""
    if not build_cmd:
        return cache_dir / "builds" / sha
    digest = hashlib.sha256(build_cmd.encode("utf-8")).hexdigest()[:12]
    return cache_dir / "builds" / f"{sha}-{digest}"


def parse_ambiguous_candidates(bisect_output: str) -> list[str]:
    """Extract candidate SHAs from git bisect's 'first bad commit could be any of:' output."""
    marker = "could be any of:"
    idx = bisect_output.lower().find(marker)
    if idx == -1:
        return []
    tail = bisect_output[idx + len(marker) :]
    shas: list[str] = []
    for line in tail.splitlines():
        m = CANDIDATE_SHA_RE.match(line)
        if m:
            shas.append(m.group(1))
        elif shas and line.strip():
            break
    return shas


def sample_revisions(revs: list[str], every: int) -> list[str]:
    """Keep every Nth revision while always preserving the first and last."""
    if every <= 1 or len(revs) <= 2:
        return list(revs)
    selected = [rev for i, rev in enumerate(revs) if i % every == 0]
    if selected[-1] != revs[-1]:
        selected.append(revs[-1])
    return selected


def build_series_schedule(
    revs: list[str], repeats: int, order: str = "mirrored"
) -> list[str]:
    """Return execution sequence across revisions (mirrored or alternating)."""
    if repeats < 1:
        raise measure.MeasurementError("--repeats must be >= 1")
    schedule: list[str] = []
    for round_idx in range(repeats):
        if order == "mirrored" and round_idx % 2 == 1:
            schedule.extend(reversed(revs))
        else:
            schedule.extend(revs)
    return schedule


def extract_metric(report: dict[str, Any], metric: str) -> float:
    """Extract a numeric metric value from a measure.py report dict."""
    if metric == "cpu_pct":
        val = report["cpu"].get("total_pct")
    elif metric in (
        "peak_rss_bytes",
        "end_rss_bytes",
        "rss_growth_bytes",
        "peak_pss_bytes",
        "peak_footprint_bytes",
    ):
        val = report["memory"].get(metric)
    else:
        raise measure.MeasurementError(f"unsupported metric: {metric!r}")
    if val is None:
        raise measure.MeasurementError(
            f"metric {metric!r} is unavailable in measurement report"
        )
    return float(val)


def parse_metric_value(metric: str, raw: str) -> float:
    """Parse a threshold or delta string matching the metric's unit."""
    if metric.endswith("_bytes"):
        try:
            return float(measure.parse_size_bytes(raw))
        except ValueError as exc:
            raise measure.MeasurementError(
                f"invalid byte threshold {raw!r}: {exc}"
            ) from exc
    cleaned = raw.strip().rstrip("%").strip()
    try:
        return float(cleaned)
    except ValueError as exc:
        raise measure.MeasurementError(
            f"invalid numeric threshold {raw!r}: {exc}"
        ) from exc


def aggregate_values(values: list[float], agg: str) -> float:
    if not values:
        raise measure.MeasurementError("cannot aggregate empty measurement list")
    if agg == "median":
        return float(statistics.median(values))
    if agg == "min":
        return min(values)
    if agg == "max":
        return max(values)
    raise measure.MeasurementError(f"unknown aggregation: {agg!r}")


def classify_metric(value: float, threshold: float, direction: str = "above") -> str:
    """Return 'bad' when the metric crosses threshold in the bad direction, else 'good'."""
    if direction == "above":
        return "bad" if value > threshold else "good"
    if direction == "below":
        return "bad" if value < threshold else "good"
    raise measure.MeasurementError(f"unknown direction: {direction!r}")


def format_metric_value(metric: str, value: float) -> str:
    if metric.endswith("_bytes"):
        return measure.format_bytes(value)
    return f"{value:.2f}%"


def _git(
    repo: Path, *args: str, check: bool = True
) -> subprocess.CompletedProcess[str]:
    proc = subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        env=_c_locale_env(),
        check=False,
    )
    if check and proc.returncode != 0:
        raise measure.MeasurementError(
            f"git {' '.join(args)} failed (exit {proc.returncode}): {proc.stderr.strip() or proc.stdout.strip()}"
        )
    return proc


def resolve_repo_root(repo_arg: str) -> Path:
    proc = _git(Path(repo_arg), "rev-parse", "--show-toplevel")
    return Path(proc.stdout.strip())


def commit_info(repo: Path, rev: str) -> dict[str, str]:
    proc = _git(repo, "show", "-s", "--format=%H%n%h%n%cI%n%s", rev)
    lines = proc.stdout.splitlines()
    return {
        "sha": lines[0] if len(lines) > 0 else rev,
        "short_sha": lines[1] if len(lines) > 1 else rev[:7],
        "date": lines[2] if len(lines) > 2 else "",
        "subject": lines[3] if len(lines) > 3 else "",
    }


def render_template(
    template: str, worktree: Path, sha: str, out_dir: Path, cache_dir: Path
) -> str:
    """Replace only the five literal placeholders, leaving shell ${VAR} and {} untouched."""
    replacements = (
        ("{worktree}", str(worktree)),
        ("{rev}", sha),
        ("{short_rev}", sha[:7]),
        ("{out_dir}", str(out_dir)),
        ("{cache_dir}", str(cache_dir)),
    )
    result = template
    for token, value in replacements:
        if token in result:
            result = result.replace(token, value)
    return result


class IsolatedWorktree:
    """Context manager for a temporary detached git worktree."""

    def __init__(self, repo: Path, initial_rev: str, keep: bool = False) -> None:
        self.repo = repo
        self.initial_rev = initial_rev
        self.keep = keep
        self.root_dir: Path | None = None
        self.worktree_path: Path | None = None

    def __enter__(self) -> Path:
        self.root_dir = Path(tempfile.mkdtemp(prefix="cpu-mem-sweep-"))
        self.worktree_path = self.root_dir / "worktree"
        _git(
            self.repo,
            "worktree",
            "add",
            "--detach",
            str(self.worktree_path),
            self.initial_rev,
        )
        return self.worktree_path

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        if self.keep:
            return
        old_int = signal.getsignal(signal.SIGINT)
        old_term = signal.getsignal(signal.SIGTERM)
        is_main = threading.current_thread() is threading.main_thread()
        if is_main:
            signal.signal(signal.SIGINT, signal.SIG_IGN)
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
        try:
            if self.worktree_path is not None:
                _git(self.worktree_path, "bisect", "reset", check=False)
                _git(
                    self.repo,
                    "worktree",
                    "remove",
                    "--force",
                    str(self.worktree_path),
                    check=False,
                )
                _git(self.repo, "worktree", "prune", check=False)
            if self.root_dir is not None and self.root_dir.exists():
                shutil.rmtree(self.root_dir, ignore_errors=True)
        finally:
            if is_main:
                signal.signal(signal.SIGINT, old_int)
                signal.signal(signal.SIGTERM, old_term)


def build_revision(
    worktree: Path,
    sha: str,
    build_cmd: str | None,
    out_dir: Path,
    cache_dir: Path,
    log_path: Path,
    timeout: float,
    use_cache: bool,
) -> tuple[bool, str]:
    """Run build_cmd in worktree for sha. Returns (ok, log_message)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    log_path.parent.mkdir(parents=True, exist_ok=True)
    marker = out_dir / ".built_ok"
    if not build_cmd:
        return True, "no build step"
    if use_cache and marker.exists():
        return True, f"cache hit ({out_dir})"

    if marker.exists():
        marker.unlink(missing_ok=True)

    rendered = render_template(build_cmd, worktree, sha, out_dir, cache_dir)
    proc = subprocess.Popen(
        rendered,
        shell=True,
        cwd=str(worktree),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        start_new_session=True,
    )
    try:
        stdout_text, _ = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        measure.terminate_process_group(proc.pid, proc=proc)
        try:
            stdout_text, _ = proc.communicate(timeout=2.0)
        except subprocess.TimeoutExpired:
            stdout_text = ""
        log_path.write_text(
            f"$ {rendered}\nTIMEOUT after {timeout}s\n{stdout_text}", encoding="utf-8"
        )
        return False, f"build timed out after {timeout:.0f}s (log: {log_path})"

    log_path.write_text(
        f"$ {rendered}\nexit={proc.returncode}\n{stdout_text}", encoding="utf-8"
    )
    if proc.returncode != 0:
        return False, f"build exited {proc.returncode} (log: {log_path})"
    marker.write_text(sha + "\n", encoding="utf-8")
    return True, f"built ({log_path})"


def measure_revision(
    worktree: Path,
    sha: str,
    run_cmd: str,
    out_dir: Path,
    cache_dir: Path,
    measure_opts: dict[str, Any],
) -> dict[str, Any]:
    rendered = render_template(run_cmd, worktree, sha, out_dir, cache_dir)
    try:
        cmd = shlex.split(rendered)
    except ValueError as exc:
        raise FatalSweepError(f"invalid shell quoting in --run-cmd: {exc}") from exc
    if not cmd:
        raise FatalSweepError("--run-cmd expanded to an empty command")
    cfg = measure.MeasureConfig(
        command=cmd,
        mode=measure_opts["mode"],
        cols=measure_opts["cols"],
        rows=measure_opts["rows"],
        screen=measure_opts["screen"],
        display=measure_opts["display"],
        isolate_env=measure_opts["isolate_env"],
        isolate_home=measure_opts["isolate_home"],
        cwd=measure_opts["cwd"] or str(worktree),
        env=measure_opts["env"],
        unset_env=measure_opts["unset_env"],
        ready_cmd=measure_opts["ready_cmd"],
        ready_window=measure_opts["ready_window"],
        ready_timeout=measure_opts["ready_timeout"],
        warmup=measure_opts["warmup"],
        duration=measure_opts["duration"],
        interval=measure_opts["interval"],
        include_children=measure_opts["include_children"],
        memmap=measure_opts["memmap"],
        top_maps=measure_opts["top_maps"],
        top_threads=measure_opts["top_threads"],
    )
    report, _ = measure.measure_target(cfg)
    return report


def _measure_opts_from_args(args: argparse.Namespace) -> dict[str, Any]:
    return {
        "mode": args.mode,
        "cols": args.cols,
        "rows": args.rows,
        "screen": args.screen,
        "display": args.display,
        "isolate_env": args.isolate_env,
        "isolate_home": args.isolate_home,
        "cwd": args.cwd,
        "env": list(args.env),
        "unset_env": list(args.unset_env),
        "ready_cmd": args.ready_cmd,
        "ready_window": args.ready_window,
        "ready_timeout": args.ready_timeout,
        "warmup": args.warmup,
        "duration": args.duration,
        "interval": args.interval,
        "include_children": args.include_children,
        "memmap": args.memmap,
        "top_maps": args.top_maps,
        "top_threads": args.top_threads,
    }


def run_series(args: argparse.Namespace) -> int:
    repo = resolve_repo_root(args.repo)
    if args.revs and args.range:
        raise measure.MeasurementError("pass either --revs or --range, not both")
    if not args.revs and not args.range:
        raise measure.MeasurementError("pass --revs REV... or --range A..B")

    if args.revs:
        raw_revs = [
            _git(repo, "rev-parse", f"{r}^{{commit}}").stdout.strip() for r in args.revs
        ]
    else:
        rev_args = ["rev-list", "--reverse"]
        if args.first_parent:
            rev_args.append("--first-parent")
        rev_args.append(args.range)
        listed = [
            line.strip()
            for line in _git(repo, *rev_args).stdout.splitlines()
            if line.strip()
        ]
        raw_revs = sample_revisions(listed, args.every)

    if not raw_revs:
        raise measure.MeasurementError("no commits matched the requested revisions")

    # Deduplicate preserving order
    revs: list[str] = []
    seen: set[str] = set()
    for sha in raw_revs:
        if sha not in seen:
            seen.add(sha)
            revs.append(sha)

    measure_opts = _measure_opts_from_args(args)
    temp_artifacts: Path | None = None
    if args.artifacts_dir:
        artifacts_dir = Path(args.artifacts_dir).resolve()
        artifacts_dir.mkdir(parents=True, exist_ok=True)
    else:
        temp_artifacts = Path(tempfile.mkdtemp(prefix="cpu-mem-series-artifacts-"))
        artifacts_dir = temp_artifacts
    cache_dir = (
        Path(args.cache_dir).resolve() if args.cache_dir else (artifacts_dir / "cache")
    )
    cache_dir.mkdir(parents=True, exist_ok=True)
    use_cache = args.cache_dir is not None

    commit_meta = {sha: commit_info(repo, sha) for sha in revs}
    build_status: dict[str, dict[str, Any]] = {}
    runs: list[dict[str, Any]] = []

    try:
        with IsolatedWorktree(repo, revs[0], keep=args.keep_worktree) as worktree:
            # Phase 1: build every revision
            buildable: list[str] = []
            for sha in revs:
                _git(worktree, "checkout", "--force", sha)
                if args.clean_between:
                    _git(worktree, "clean", "-fdx", check=False)
                out_dir = build_out_dir(cache_dir, sha, args.build_cmd)
                log_path = artifacts_dir / "logs" / f"{sha[:7]}.build.log"
                ok, msg = build_revision(
                    worktree=worktree,
                    sha=sha,
                    build_cmd=args.build_cmd,
                    out_dir=out_dir,
                    cache_dir=cache_dir,
                    log_path=log_path,
                    timeout=args.build_timeout,
                    use_cache=use_cache,
                )
                build_status[sha] = {"ok": ok, "message": msg, "out_dir": str(out_dir)}
                if ok:
                    buildable.append(sha)

            # Phase 2: interleaved measurements across buildable commits
            schedule = build_series_schedule(buildable, args.repeats, args.order)
            for idx, sha in enumerate(schedule, start=1):
                _git(worktree, "checkout", "--force", sha)
                out_dir = Path(build_status[sha]["out_dir"])
                try:
                    report = measure_revision(
                        worktree=worktree,
                        sha=sha,
                        run_cmd=args.run_cmd,
                        out_dir=out_dir,
                        cache_dir=cache_dir,
                        measure_opts=measure_opts,
                    )
                    runs.append(
                        {"index": idx, "sha": sha, "ok": True, "report": report}
                    )
                except measure.MeasurementError as exc:
                    runs.append(
                        {"index": idx, "sha": sha, "ok": False, "error": str(exc)}
                    )
    finally:
        if temp_artifacts is not None and temp_artifacts.exists():
            shutil.rmtree(temp_artifacts, ignore_errors=True)

    # Summarize per commit
    summary_rows: list[dict[str, Any]] = []
    for sha in revs:
        meta = commit_meta[sha]
        binfo = build_status[sha]
        sha_runs = [r for r in runs if r["sha"] == sha and r["ok"]]
        sha_errs = [r["error"] for r in runs if r["sha"] == sha and not r["ok"]]
        if not binfo["ok"]:
            status = "build_failed"
            med_cpu = med_rss = med_pss = med_fp = None
        elif not sha_runs:
            status = "measure_failed"
            med_cpu = med_rss = med_pss = med_fp = None
        else:
            status = "ok"
            med_cpu = round(
                statistics.median(r["report"]["cpu"]["total_pct"] for r in sha_runs), 3
            )
            med_rss = round(
                statistics.median(
                    r["report"]["memory"]["peak_rss_bytes"] for r in sha_runs
                )
            )
            pss_vals = [
                r["report"]["memory"]["peak_pss_bytes"]
                for r in sha_runs
                if r["report"]["memory"].get("peak_pss_bytes") is not None
            ]
            fp_vals = [
                r["report"]["memory"]["peak_footprint_bytes"]
                for r in sha_runs
                if r["report"]["memory"].get("peak_footprint_bytes") is not None
            ]
            med_pss = round(statistics.median(pss_vals)) if pss_vals else None
            med_fp = round(statistics.median(fp_vals)) if fp_vals else None
        summary_rows.append(
            {
                **meta,
                "status": status,
                "build_message": binfo["message"],
                "runs_ok": len(sha_runs),
                "errors": sha_errs,
                "median_cpu_pct": med_cpu,
                "median_peak_rss_bytes": med_rss,
                "median_peak_pss_bytes": med_pss,
                "median_peak_footprint_bytes": med_fp,
            }
        )

    result = {
        "mode": "series",
        "repo": str(repo),
        "order": args.order,
        "repeats": args.repeats,
        "revisions": summary_rows,
        "runs": runs,
    }

    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        print(
            f"Series sweep ({len(revs)} commits, order={args.order}, repeats={args.repeats}):"
        )
        for row in summary_rows:
            if row["status"] != "ok":
                reason = (
                    row["errors"][0]
                    if row["status"] == "measure_failed" and row["errors"]
                    else row["build_message"]
                )
                print(
                    f"  {row['short_sha']}  {row['status']:<14}  {row['subject']} ({reason})"
                )
                continue
            extra = ""
            if row["median_peak_pss_bytes"] is not None:
                extra = f"  PSS {measure.format_bytes(row['median_peak_pss_bytes'])}"
            elif row["median_peak_footprint_bytes"] is not None:
                extra = (
                    f"  FP {measure.format_bytes(row['median_peak_footprint_bytes'])}"
                )
            print(
                f"  {row['short_sha']}  CPU {row['median_cpu_pct']:6.2f}%  "
                f"RSS {measure.format_bytes(row['median_peak_rss_bytes'])}{extra}  "
                f"({row['runs_ok']} runs)  {row['subject']}"
            )
    return 0 if any(row["status"] == "ok" for row in summary_rows) else 2


def _validate_sweep_env(mode: str, run_cmd: str, metric: str | None = None) -> None:
    if mode == "xvfb":
        if not sys.platform.startswith("linux"):
            raise FatalSweepError("--mode xvfb is only supported on Linux")
        if not shutil.which("Xvfb"):
            raise FatalSweepError("--mode xvfb requires Xvfb on PATH")
    if metric == "peak_pss_bytes" and not sys.platform.startswith("linux"):
        raise FatalSweepError("--metric peak_pss_bytes is only available on Linux")
    if metric == "peak_footprint_bytes" and sys.platform != "darwin":
        raise FatalSweepError(
            "--metric peak_footprint_bytes is only available on macOS"
        )
    sample_rendered = render_template(
        run_cmd, Path("/w"), "0" * 40, Path("/o"), Path("/c")
    )
    try:
        tokens = shlex.split(sample_rendered)
    except ValueError as exc:
        raise FatalSweepError(f"invalid shell quoting in --run-cmd: {exc}") from exc
    if not tokens:
        raise FatalSweepError("--run-cmd cannot be empty")


def run_bisect_step(config_path: str) -> int:
    """Internal entrypoint invoked by `git bisect run`.

    Exits 0 (good), 1 (bad), 125 (skip build/runtime failure), or 128 (abort bisect
    on fatal config/platform/unexpected errors so git never mislabels a commit bad).
    """
    try:
        cfg = json.loads(Path(config_path).read_text(encoding="utf-8"))
        worktree = Path(cfg["worktree"])
        cache_dir = Path(cfg["cache_dir"])
        artifacts_dir = Path(cfg["artifacts_dir"])
        steps_log = Path(cfg["steps_log"])
        metric = cfg["metric"]
        threshold = float(cfg["threshold"])
        direction = cfg["direction"]
        repeats = int(cfg["repeats"])
        agg = cfg["agg"]
        use_cache = bool(cfg["use_cache"])

        meta = commit_info(worktree, "HEAD")
        sha = meta["sha"]
        if cfg.get("clean_between"):
            _git(worktree, "clean", "-fdx", check=False)

        out_dir = build_out_dir(cache_dir, sha, cfg["build_cmd"])
        log_path = artifacts_dir / "logs" / f"{sha[:7]}.build.log"
        ok, build_msg = build_revision(
            worktree=worktree,
            sha=sha,
            build_cmd=cfg["build_cmd"],
            out_dir=out_dir,
            cache_dir=cache_dir,
            log_path=log_path,
            timeout=float(cfg["build_timeout"]),
            use_cache=use_cache,
        )

        def record(entry: dict[str, Any]) -> None:
            with open(steps_log, "a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry) + "\n")

        if not ok:
            record(
                {
                    **meta,
                    "verdict": "skip",
                    "reason": "build_failed",
                    "detail": build_msg,
                }
            )
            print(
                f"[bisect] {meta['short_sha']} SKIP (build failed): {meta['subject']}",
                file=sys.stderr,
            )
            return 125

        values: list[float] = []
        reports: list[dict[str, Any]] = []
        for _ in range(repeats):
            try:
                rep = measure_revision(
                    worktree=worktree,
                    sha=sha,
                    run_cmd=cfg["run_cmd"],
                    out_dir=out_dir,
                    cache_dir=cache_dir,
                    measure_opts=cfg["measure_opts"],
                )
                val = extract_metric(rep, metric)
            except FatalSweepError as exc:
                print(f"[bisect] ABORT: {exc}", file=sys.stderr)
                return 128
            except measure.MeasurementError as exc:
                record(
                    {
                        **meta,
                        "verdict": "skip",
                        "reason": "measure_failed",
                        "detail": str(exc),
                    }
                )
                print(
                    f"[bisect] {meta['short_sha']} SKIP (measure failed: {exc}): {meta['subject']}",
                    file=sys.stderr,
                )
                return 125
            values.append(val)
            reports.append(rep)

        agg_val = aggregate_values(values, agg)
        verdict = classify_metric(agg_val, threshold, direction)
        record(
            {
                **meta,
                "verdict": verdict,
                "metric": metric,
                "values": values,
                "aggregated": agg_val,
                "threshold": threshold,
                "reports": reports,
            }
        )
        print(
            f"[bisect] {meta['short_sha']} {verdict.upper()} "
            f"{metric}={format_metric_value(metric, agg_val)} "
            f"(threshold {format_metric_value(metric, threshold)}): {meta['subject']}",
            file=sys.stderr,
        )
        return 0 if verdict == "good" else 1
    except Exception as exc:  # noqa: BLE001 - git bisect treats exit 1 as BAD; must abort with 128
        print(f"[bisect] ABORT (unexpected error): {exc}", file=sys.stderr)
        return 128


def run_bisect(args: argparse.Namespace) -> int:
    _validate_sweep_env(args.mode, args.run_cmd, metric=args.metric)
    repo = resolve_repo_root(args.repo)
    good_sha = _git(repo, "rev-parse", f"{args.good}^{{commit}}").stdout.strip()
    bad_sha = _git(repo, "rev-parse", f"{args.bad}^{{commit}}").stdout.strip()
    if good_sha == bad_sha:
        raise measure.MeasurementError("--good and --bad resolve to the same commit")

    threshold_modes = sum(
        x is not None for x in (args.threshold, args.max_delta, args.max_ratio)
    )
    if threshold_modes != 1:
        raise measure.MeasurementError(
            "specify exactly one of --threshold, --max-delta, or --max-ratio"
        )
    if args.repeats < 1:
        raise measure.MeasurementError("--repeats must be >= 1")

    measure_opts = _measure_opts_from_args(args)
    temp_artifacts: Path | None = None
    if args.artifacts_dir:
        artifacts_dir = Path(args.artifacts_dir).resolve()
        artifacts_dir.mkdir(parents=True, exist_ok=True)
    else:
        temp_artifacts = Path(tempfile.mkdtemp(prefix="cpu-mem-bisect-artifacts-"))
        artifacts_dir = temp_artifacts
    cache_dir = (
        Path(args.cache_dir).resolve() if args.cache_dir else (artifacts_dir / "cache")
    )
    cache_dir.mkdir(parents=True, exist_ok=True)
    use_cache = args.cache_dir is not None

    baseline_value: float | None = None
    steps: list[dict[str, Any]] = []
    culprit: dict[str, str] | None = None
    candidate_commits: list[dict[str, str]] = []
    bisect_status = "failed"
    bisect_stdout = ""
    bisect_stderr = ""

    try:
        with IsolatedWorktree(repo, good_sha, keep=args.keep_worktree) as worktree:
            if args.threshold is not None:
                threshold = parse_metric_value(args.metric, args.threshold)
            else:
                out_dir = build_out_dir(cache_dir, good_sha, args.build_cmd)
                log_path = artifacts_dir / "logs" / f"{good_sha[:7]}.baseline.build.log"
                ok, msg = build_revision(
                    worktree=worktree,
                    sha=good_sha,
                    build_cmd=args.build_cmd,
                    out_dir=out_dir,
                    cache_dir=cache_dir,
                    log_path=log_path,
                    timeout=args.build_timeout,
                    use_cache=use_cache,
                )
                if not ok:
                    raise measure.MeasurementError(
                        f"baseline --good commit failed to build: {msg}"
                    )
                base_vals: list[float] = []
                for _ in range(args.repeats):
                    rep = measure_revision(
                        worktree=worktree,
                        sha=good_sha,
                        run_cmd=args.run_cmd,
                        out_dir=out_dir,
                        cache_dir=cache_dir,
                        measure_opts=measure_opts,
                    )
                    base_vals.append(extract_metric(rep, args.metric))
                baseline_value = aggregate_values(base_vals, args.agg)
                if args.max_delta is not None:
                    delta = parse_metric_value(args.metric, args.max_delta)
                    threshold = (
                        baseline_value + delta
                        if args.direction == "above"
                        else baseline_value - delta
                    )
                else:
                    assert args.max_ratio is not None
                    threshold = baseline_value * args.max_ratio

            steps_log = artifacts_dir / "bisect-steps.jsonl"
            steps_log.write_text("", encoding="utf-8")
            step_cfg_path = artifacts_dir / "bisect-config.json"
            step_cfg = {
                "worktree": str(worktree),
                "cache_dir": str(cache_dir),
                "artifacts_dir": str(artifacts_dir),
                "steps_log": str(steps_log),
                "build_cmd": args.build_cmd,
                "run_cmd": args.run_cmd,
                "build_timeout": args.build_timeout,
                "clean_between": args.clean_between,
                "use_cache": use_cache,
                "metric": args.metric,
                "threshold": threshold,
                "direction": args.direction,
                "repeats": args.repeats,
                "agg": args.agg,
                "measure_opts": measure_opts,
            }
            step_cfg_path.write_text(json.dumps(step_cfg, indent=2), encoding="utf-8")

            start_proc = _git(worktree, "bisect", "start", bad_sha, good_sha)
            if FIRST_BAD_RE.search(start_proc.stdout):
                bisect_stdout = start_proc.stdout
                bisect_stderr = start_proc.stderr
            else:
                run_proc = subprocess.run(
                    [
                        "git",
                        "-C",
                        str(worktree),
                        "bisect",
                        "run",
                        sys.executable,
                        str(Path(__file__).resolve()),
                        "_bisect-step",
                        str(step_cfg_path),
                    ],
                    capture_output=True,
                    text=True,
                    env=_c_locale_env(),
                    check=False,
                )
                bisect_stdout = start_proc.stdout + "\n" + run_proc.stdout
                bisect_stderr = start_proc.stderr + "\n" + run_proc.stderr

            for line in steps_log.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    steps.append(json.loads(line))

            match = FIRST_BAD_RE.search(bisect_stdout)
            if match:
                culprit = commit_info(worktree, match.group(1))
                bisect_status = "found"
            elif (
                "only 'skip'ped commits left" in bisect_stdout.lower()
                or "only 'skip'ped commits left" in bisect_stderr.lower()
            ):
                bisect_status = "ambiguous_skips"
                candidate_commits = [
                    commit_info(worktree, sha)
                    for sha in parse_ambiguous_candidates(
                        bisect_stdout + "\n" + bisect_stderr
                    )
                ]
            else:
                bisect_status = "failed"
    finally:
        if temp_artifacts is not None and temp_artifacts.exists():
            shutil.rmtree(temp_artifacts, ignore_errors=True)

    result = {
        "mode": "bisect",
        "repo": str(repo),
        "good": good_sha,
        "bad": bad_sha,
        "metric": args.metric,
        "direction": args.direction,
        "baseline_value": baseline_value,
        "threshold": threshold,
        "status": bisect_status,
        "first_bad_commit": culprit,
        "candidate_commits": candidate_commits,
        "steps": steps,
        "git_bisect_output": bisect_stdout.strip(),
    }

    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        print(
            f"Bisect ({good_sha[:7]}..{bad_sha[:7]}, metric={args.metric}, "
            f"threshold={format_metric_value(args.metric, threshold)}, status={bisect_status}):"
        )
        if culprit:
            print(
                f"First bad commit: {culprit['sha']} ({culprit['date']}) {culprit['subject']}"
            )
        elif bisect_status == "ambiguous_skips":
            print(
                "Result: ambiguous because remaining commits were skipped. Candidates:"
            )
            for cand in candidate_commits:
                print(f"  {cand['sha']} ({cand['date']}) {cand['subject']}")
        else:
            print(
                f"Result: bisect did not isolate a commit.\n{bisect_stdout.strip()}\n{bisect_stderr.strip()}"
            )
        print("Steps:")
        for step in steps:
            if step["verdict"] == "skip":
                print(
                    f"  {step['short_sha']}  SKIP  {step.get('reason', '')}  {step['subject']}"
                )
            else:
                print(
                    f"  {step['short_sha']}  {step['verdict'].upper():<4}  "
                    f"{format_metric_value(args.metric, step['aggregated'])}  {step['subject']}"
                )

    return 0 if bisect_status == "found" else 2


def _add_shared_sweep_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--repo", default=".", help="Path to git repository (default: .)."
    )
    parser.add_argument(
        "--build-cmd",
        default=None,
        help="Shell command run in {worktree} to build each revision. Placeholders: {worktree}, {rev}, {short_rev}, {out_dir}, {cache_dir}.",
    )
    parser.add_argument(
        "--run-cmd",
        required=True,
        help="Command to measure (shlex-split, exec'd directly without a shell). Supports the same placeholders.",
    )
    parser.add_argument(
        "--build-timeout",
        type=float,
        default=600.0,
        help="Build timeout per revision in seconds (default: 600).",
    )
    parser.add_argument(
        "--cache-dir",
        default=None,
        help="Persist build outputs per commit SHA to skip rebuilds on reruns.",
    )
    parser.add_argument(
        "--artifacts-dir",
        default=None,
        help="Directory to retain per-commit build logs.",
    )
    parser.add_argument(
        "--clean-between",
        action="store_true",
        help="Run `git clean -fdx` in the isolated worktree between commits (off by default to keep build caches).",
    )
    parser.add_argument(
        "--keep-worktree",
        action="store_true",
        help="Leave the temporary git worktree on disk for inspection.",
    )
    measure.add_common_measure_args(parser)
    parser.add_argument(
        "--json", action="store_true", help="Emit JSON report to stdout."
    )
    parser.add_argument(
        "--output", default=None, help="Also write JSON report to this file."
    )


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Sweep historical commits or run automated git bisect on CPU/memory metrics.",
    )
    sub = parser.add_subparsers(dest="subcommand", required=True)

    series = sub.add_parser("series", help="Build and measure a sequence of commits.")
    _add_shared_sweep_args(series)
    series.add_argument(
        "--revs", nargs="+", default=None, help="Explicit list of commits/tags."
    )
    series.add_argument(
        "--range", default=None, help="Git revision range such as v1.0..HEAD."
    )
    series.add_argument(
        "--every",
        type=int,
        default=1,
        help="Sample every Nth commit in --range, keeping endpoints (default: 1).",
    )
    series.add_argument(
        "--first-parent",
        action="store_true",
        help="Follow only first-parent history when expanding --range.",
    )
    series.add_argument(
        "--repeats", type=int, default=2, help="Runs per commit (default: 2)."
    )
    series.add_argument(
        "--order",
        choices=("mirrored", "alternating"),
        default="mirrored",
        help="Interleaving order across commits (default: mirrored).",
    )

    bisect = sub.add_parser(
        "bisect",
        help="Automate git bisect to isolate the first regressing commit.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Bisect step exit semantics:\n"
            "  0    Good (metric within threshold)\n"
            "  1    Bad (metric crossed threshold)\n"
            "  125  Skip (commit failed to build, launch, or become ready)\n"
            "  128  Abort (fatal config or platform error)\n"
        ),
    )
    _add_shared_sweep_args(bisect)
    bisect.add_argument("--good", required=True, help="Known good commit/tag.")
    bisect.add_argument(
        "--bad", default="HEAD", help="Known bad commit/tag (default: HEAD)."
    )
    bisect.add_argument(
        "--metric",
        choices=METRICS,
        required=True,
        help="Metric to classify commits on.",
    )
    bisect.add_argument(
        "--threshold",
        default=None,
        help="Absolute threshold (e.g. 100MB for *_bytes, 5.0 for cpu_pct).",
    )
    bisect.add_argument(
        "--max-delta",
        default=None,
        help="Measure --good first and flag commits exceeding baseline + delta.",
    )
    bisect.add_argument(
        "--max-ratio",
        type=float,
        default=None,
        help="Measure --good first and flag commits exceeding baseline * ratio (e.g. 1.5).",
    )
    bisect.add_argument(
        "--direction",
        choices=("above", "below"),
        default="above",
        help="Whether values above (default) or below threshold are bad.",
    )
    bisect.add_argument(
        "--repeats",
        type=int,
        default=1,
        help="Measurements per bisect step (default: 1).",
    )
    bisect.add_argument(
        "--agg",
        choices=("median", "min", "max"),
        default="median",
        help="Aggregation across --repeats (default: median).",
    )

    internal = sub.add_parser("_bisect-step", help=argparse.SUPPRESS)
    internal.add_argument("config_path")

    return parser


def main(argv: list[str] | None = None) -> int:
    def _handle_sig(signum: int, _frame: Any) -> None:
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)

    parser = build_arg_parser()
    args = parser.parse_args(argv)
    if args.subcommand == "_bisect-step":
        return run_bisect_step(args.config_path)
    try:
        if args.subcommand == "series":
            _validate_sweep_env(args.mode, args.run_cmd)
            return run_series(args)
        if args.subcommand == "bisect":
            return run_bisect(args)
    except measure.MeasurementError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
