#!/usr/bin/env python3
"""Cross-platform CPU stack capture (Linux perf, macOS sample) and offline analysis.

Source: ai-registry cpu-mem-debugging/scripts/stacks.py
Dependencies: Python 3.9+ stdlib only for `analyze` and `--pid` capture;
launching a target command in `capture` reuses sibling measure.py.
"""

from __future__ import annotations

import argparse
import collections
import dataclasses
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

PERF_HEADER_RE = re.compile(
    r"^(.+?)\s+(?:\d+/)?(\d+)\s+(?:\[\d+\]\s+)?([\d.]+):\s+(?:(\d+)\s+)?\S+:"
)
SAMPLE_THREAD_RE = re.compile(r"^\s+(\d+)\s+Thread_(\d+)\s*(.*)$")
SAMPLE_FRAME_RE = re.compile(r"^(\s+[+!:| ]*)(\d+)\s+(.+?)\s*$")
SAMPLE_FRAME_DETAIL_RE = re.compile(r"^(.*?)\s+\(in\s+([^)]+)\)(?:\s+.*)?$")
HEX_IP_RE = re.compile(r"^[0-9a-fA-F]+\s+")


class StackError(RuntimeError):
    """Raised on invalid input, unsupported platform, or capture failure."""


@dataclasses.dataclass
class StackSample:
    tid: str
    comm: str
    timestamp: float | None
    weight: int
    frames: list[str]  # innermost first, each as "symbol (dso)"


def short_frame(frame: str) -> str:
    """Return a readable symbol without file suffix, hex offset, or nested generics."""
    text = re.sub(r"\s+\([^()]*\)$", "", frame)
    text = re.sub(r"\+0x[0-9a-fA-F]+$", "", text)
    for _ in range(3):
        updated = re.sub(r"<[^<>]*>", "<>", text)
        if updated == text:
            break
        text = updated
    return text.strip()[:120]


def file_of_frame(frame: str) -> str:
    """Return the program or library basename for a frame."""
    match = re.search(r"\(([^()]*)\)$", frame)
    if not match:
        return "?"
    return match.group(1).rsplit("/", 1)[-1] or "?"


def detect_format(text: str) -> str:
    """Auto-detect Linux `perf script` vs macOS `sample` output."""
    if "Call graph:" in text and SAMPLE_THREAD_RE.search(text):
        return "sample"
    for line in text.splitlines()[:200]:
        if PERF_HEADER_RE.match(line):
            return "perf"
    if "Call graph:" in text:
        return "sample"
    raise StackError(
        "could not detect stack format (expected Linux perf script or macOS sample)"
    )


def parse_perf_script(text: str) -> list[StackSample]:
    """Parse Linux `perf script` output into normalized StackSample items."""
    samples: list[StackSample] = []
    cur_comm = ""
    cur_tid = ""
    cur_ts: float | None = None
    cur_weight = 1
    frames: list[str] = []
    in_sample = False

    def flush() -> None:
        nonlocal frames, in_sample
        if in_sample and frames:
            samples.append(
                StackSample(
                    tid=cur_tid,
                    comm=cur_comm,
                    timestamp=cur_ts,
                    weight=cur_weight,
                    frames=frames,
                )
            )
        frames = []
        in_sample = False

    for line in text.splitlines():
        if not line.strip():
            flush()
            continue
        if not line.startswith((" ", "\t")):
            flush()
            match = PERF_HEADER_RE.match(line)
            if match:
                cur_comm = match.group(1).strip()
                cur_tid = match.group(2)
                cur_ts = float(match.group(3))
                cur_weight = int(match.group(4)) if match.group(4) else 1
                in_sample = True
        elif in_sample:
            stripped = line.strip()
            frame = HEX_IP_RE.sub("", stripped)
            if frame:
                frames.append(frame)
    flush()
    return samples


def _normalize_sample_frame(raw: str) -> str:
    match = SAMPLE_FRAME_DETAIL_RE.match(raw)
    if match:
        sym = match.group(1).strip() or "???"
        dso = match.group(2).strip()
        return f"{sym} ({dso})"
    cleaned = re.sub(r"\s+\[0x[0-9a-fA-F]+\]\s*$", "", raw).strip()
    return cleaned


@dataclasses.dataclass
class _SampleNode:
    indent: int
    count: int
    frame: str
    children: list[_SampleNode] = dataclasses.field(default_factory=list)


def parse_macos_sample(text: str) -> list[StackSample]:
    """Parse macOS `sample` Call graph section into normalized StackSample items."""
    lines = text.splitlines()
    start_idx: int | None = None
    for idx, line in enumerate(lines):
        if line.strip() == "Call graph:":
            start_idx = idx + 1
            break
    if start_idx is None:
        raise StackError("macOS sample output missing 'Call graph:' section")

    samples: list[StackSample] = []

    def emit_tree(tid: str, comm: str, roots: list[_SampleNode]) -> None:
        def walk(node: _SampleNode, ancestors: list[str]) -> None:
            path = [*ancestors, node.frame]
            child_sum = sum(ch.count for ch in node.children)
            self_weight = max(0, node.count - child_sum)
            if self_weight > 0:
                samples.append(
                    StackSample(
                        tid=tid,
                        comm=comm,
                        timestamp=None,
                        weight=self_weight,
                        frames=list(reversed(path)),
                    )
                )
            for child in node.children:
                walk(child, path)

        for root in roots:
            walk(root, [])

    cur_tid: str | None = None
    cur_comm = ""
    roots: list[_SampleNode] = []
    stack: list[_SampleNode] = []

    for line in lines[start_idx:]:
        stripped = line.strip()
        if not stripped:
            if cur_tid is not None:
                emit_tree(cur_tid, cur_comm, roots)
                cur_tid = None
                roots = []
                stack = []
            continue
        if not line.startswith((" ", "\t")):
            # End of Call graph section (e.g., "Total number in stack...")
            break

        tmatch = SAMPLE_THREAD_RE.match(line)
        if tmatch:
            if cur_tid is not None:
                emit_tree(cur_tid, cur_comm, roots)
            cur_tid = tmatch.group(2)
            label = tmatch.group(3).strip().lstrip(":").strip()
            cur_comm = label or f"Thread_{cur_tid}"
            roots = []
            stack = []
            continue

        if cur_tid is None:
            continue
        fmatch = SAMPLE_FRAME_RE.match(line)
        if not fmatch:
            continue
        prefix, count_str, raw_frame = fmatch.group(1), fmatch.group(2), fmatch.group(3)
        node = _SampleNode(
            indent=len(prefix),
            count=int(count_str),
            frame=_normalize_sample_frame(raw_frame),
        )
        while stack and stack[-1].indent >= node.indent:
            stack.pop()
        if stack:
            stack[-1].children.append(node)
        else:
            roots.append(node)
        stack.append(node)

    if cur_tid is not None:
        emit_tree(cur_tid, cur_comm, roots)
    return samples


def load_samples(path: str | Path, fmt: str = "auto") -> tuple[str, list[StackSample]]:
    text = Path(path).read_text(encoding="utf-8", errors="replace")
    detected = detect_format(text) if fmt == "auto" else fmt
    if detected == "perf":
        return detected, parse_perf_script(text)
    if detected == "sample":
        return detected, parse_macos_sample(text)
    raise StackError(f"unsupported stack format: {detected!r}")


def filter_thread(samples: list[StackSample], thread: str | None) -> list[StackSample]:
    if not thread:
        return samples
    exact = [s for s in samples if s.tid == thread]
    if exact:
        return exact
    needle = thread.lower()
    return [s for s in samples if needle in s.comm.lower()]


def analyze_threads(samples: list[StackSample]) -> list[dict[str, Any]]:
    by_tid: dict[tuple[str, str], list[int]] = {}
    total_weight = sum(s.weight for s in samples)
    for s in samples:
        bucket = by_tid.setdefault((s.tid, s.comm), [0, 0])
        bucket[0] += 1
        bucket[1] += s.weight
    rows = [
        {
            "tid": tid,
            "comm": comm,
            "samples": vals[0],
            "weight": vals[1],
            "share_pct": round(
                (vals[1] / total_weight * 100.0) if total_weight else 0.0, 2
            ),
        }
        for (tid, comm), vals in by_tid.items()
    ]
    rows.sort(key=lambda r: (-r["weight"], r["tid"]))
    return rows


def analyze_tree(
    samples: list[StackSample], root: str, depth: int = 6, min_pct: float = 1.5
) -> dict[str, Any]:
    calls: dict[tuple[str, ...], int] = collections.defaultdict(int)
    total = 0
    under = 0
    for s in samples:
        total += s.weight
        outermost_first = list(reversed(s.frames))
        at = next((i for i, frame in enumerate(outermost_first) if root in frame), None)
        if at is None:
            continue
        under += s.weight
        below = [short_frame(f) for f in outermost_first[at + 1 :]]
        for cut in range(1, min(depth, len(below)) + 1):
            calls[tuple(below[:cut])] += s.weight
    if under == 0:
        raise StackError(f"no sample contains {root!r}")

    children_by_parent: dict[tuple[str, ...], list[tuple[str, ...]]] = (
        collections.defaultdict(list)
    )
    for call in calls:
        children_by_parent[call[:-1]].append(call)

    nodes: list[dict[str, Any]] = []

    def emit(parent: tuple[str, ...]) -> None:
        for call in sorted(
            children_by_parent.get(parent, ()), key=lambda c: (-calls[c], c[-1])
        ):
            share_pct = calls[call] / under * 100.0
            if share_pct < min_pct:
                continue
            nodes.append(
                {
                    "depth": len(call),
                    "symbol": call[-1],
                    "share_of_root_pct": round(share_pct, 2),
                    "weight": calls[call],
                }
            )
            emit(call)

    emit(())
    return {
        "root": root,
        "under_share_pct": round(under / total * 100.0, 2) if total else 0.0,
        "under_weight": under,
        "total_weight": total,
        "nodes": nodes,
    }


def analyze_hotspots(
    samples: list[StackSample],
    scale_ms: float | None = None,
    under: str = "",
    without: list[str] | None = None,
    limit: int = 30,
) -> dict[str, Any]:
    without_list = without or []
    spent: dict[str, int] = collections.defaultdict(int)
    total = 0
    selected = 0
    for s in samples:
        total += s.weight
        joined = " | ".join(s.frames)
        if (not under or under in joined) and not any(
            w in joined for w in without_list
        ):
            selected += s.weight
            spent[short_frame(s.frames[0])] += s.weight
    if total == 0:
        raise StackError("no samples matched selection")

    rows: list[dict[str, Any]] = []
    for func, weight in sorted(spent.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]:
        share_pct = weight / total * 100.0
        entry: dict[str, Any] = {
            "symbol": func,
            "weight": weight,
            "share_pct": round(share_pct, 2),
        }
        if scale_ms is not None:
            entry["ms_per_sec"] = round(weight / total * scale_ms, 3)
        rows.append(entry)

    out: dict[str, Any] = {
        "selected_share_pct": round(selected / total * 100.0, 2),
        "total_weight": total,
        "selected_weight": selected,
        "hotspots": rows,
    }
    if scale_ms is not None:
        out["scale_ms"] = scale_ms
        out["selected_ms_per_sec"] = round(selected / total * scale_ms, 3)
    return out


def analyze_bursts(
    samples: list[StackSample], gap_ms: float = 4.0, long_ms: float = 3.0
) -> dict[str, Any]:
    taken = sorted((s.timestamp, s.weight) for s in samples if s.timestamp is not None)
    if len(taken) < 2:
        raise StackError(
            "burst analysis requires at least two timestamped samples (Linux perf script)"
        )
    gap_sec = gap_ms / 1000.0
    long_sec = long_ms / 1000.0

    bursts: list[tuple[float, int]] = []
    start = last = taken[0][0]
    weight = 0
    for at, w in taken:
        if at - last > gap_sec:
            bursts.append((last - start, weight))
            start, weight = at, 0
        last = at
        weight += w
    bursts.append((last - start, weight))

    span = max(taken[-1][0] - taken[0][0], 1e-6)
    total = sum(w for _, w in bursts)
    long_bursts = [b for b in bursts if b[0] >= long_sec]
    short_bursts = [b for b in bursts if b[0] < long_sec]

    return {
        "samples": len(taken),
        "span_seconds": round(span, 3),
        "total_bursts": len(bursts),
        "gap_ms": gap_ms,
        "long_ms": long_ms,
        "long_bursts": {
            "count": len(long_bursts),
            "per_sec": round(len(long_bursts) / span, 2),
            "share_pct": round(sum(w for _, w in long_bursts) / total * 100.0, 2)
            if total
            else 0.0,
        },
        "short_bursts": {
            "count": len(short_bursts),
            "per_sec": round(len(short_bursts) / span, 2),
            "share_pct": round(sum(w for _, w in short_bursts) / total * 100.0, 2)
            if total
            else 0.0,
        },
    }


def parse_bucket_rule(raw: str) -> tuple[str, list[str]]:
    if "=" not in raw:
        raise StackError(f"--rule expects LABEL=SUBSTR[,SUBSTR...], got {raw!r}")
    label, needles_raw = raw.split("=", 1)
    label = label.strip()
    needles = [n.strip() for n in needles_raw.split(",") if n.strip()]
    if not label or not needles:
        raise StackError(
            f"invalid --rule {raw!r}: label and at least one substring required"
        )
    return label, needles


def analyze_buckets(
    samples: list[StackSample],
    rules: list[tuple[str, list[str]]],
    scale_ms: float | None = None,
) -> dict[str, Any]:
    spent: dict[str, int] = collections.defaultdict(int)
    total = 0
    for s in samples:
        total += s.weight
        stack_str = " | ".join(s.frames)
        matched = next(
            (
                label
                for label, needles in rules
                if any(needle in stack_str for needle in needles)
            ),
            f"unmatched in {file_of_frame(s.frames[0])}",
        )
        spent[matched] += s.weight
    if total == 0:
        raise StackError("no samples to bucket")

    rows: list[dict[str, Any]] = []
    for label, weight in sorted(spent.items(), key=lambda kv: (-kv[1], kv[0])):
        entry: dict[str, Any] = {
            "bucket": label,
            "weight": weight,
            "share_pct": round(weight / total * 100.0, 2),
        }
        if scale_ms is not None:
            entry["ms_per_sec"] = round(weight / total * scale_ms, 3)
        rows.append(entry)
    return {"total_weight": total, "buckets": rows}


def analyze_diff(
    before: list[StackSample],
    after: list[StackSample],
    mode: str = "self",
    limit: int = 25,
) -> dict[str, Any]:
    def symbol_shares(items: list[StackSample]) -> dict[str, float]:
        total = sum(s.weight for s in items)
        if total == 0:
            raise StackError("cannot diff empty sample set")
        weights: dict[str, int] = collections.defaultdict(int)
        for s in items:
            if mode == "self":
                weights[short_frame(s.frames[0])] += s.weight
            else:
                for sym in {short_frame(f) for f in s.frames}:
                    weights[sym] += s.weight
        return {sym: w / total * 100.0 for sym, w in weights.items()}

    b_shares = symbol_shares(before)
    a_shares = symbol_shares(after)
    rows: list[dict[str, Any]] = []
    for sym in set(b_shares) | set(a_shares):
        b = b_shares.get(sym, 0.0)
        a = a_shares.get(sym, 0.0)
        delta = a - b
        if abs(delta) < 0.01:
            continue
        rows.append(
            {
                "symbol": sym,
                "before_pct": round(b, 2),
                "after_pct": round(a, 2),
                "delta_pp": round(delta, 2),
            }
        )
    rows.sort(key=lambda r: (-abs(r["delta_pp"]), r["symbol"]))
    return {"mode": mode, "deltas": rows[:limit]}


def _capture_linux(
    pid: int,
    duration: float,
    out_prefix: Path,
    freq: int,
    unwinder: str,
    use_sudo: bool,
) -> Path:
    if not shutil.which("perf"):
        raise StackError("perf is not installed on PATH")
    graph = "fp" if unwinder == "fp" else "dwarf,16384"
    data_path = Path(f"{out_prefix}.perf.data")
    stacks_path = Path(f"{out_prefix}.stacks.txt")
    data_path.parent.mkdir(parents=True, exist_ok=True)
    # Remove any stale perf.data from an earlier run so a failed record never replays old data.
    if data_path.exists():
        try:
            data_path.unlink()
        except OSError:
            if use_sudo:
                subprocess.run(
                    ["sudo", "-n", "rm", "-f", str(data_path)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )

    prefix = ["sudo", "-n"] if use_sudo else []
    rec_cmd = [
        *prefix,
        "perf",
        "record",
        "-F",
        str(freq),
        "--call-graph",
        graph,
        "-p",
        str(pid),
        "-o",
        str(data_path),
        "--",
        "sleep",
        str(duration),
    ]
    rec = subprocess.run(rec_cmd, capture_output=True, text=True, check=False)
    data_empty = (not data_path.exists()) or (data_path.stat().st_size == 0)
    if rec.returncode != 0 and data_empty:
        data_path.unlink(missing_ok=True)
        hint = ""
        if not use_sudo and (
            "paranoid" in rec.stderr.lower() or "permission" in rec.stderr.lower()
        ):
            hint = " (retry with --sudo if passwordless sudo is configured for perf; never relax perf_event_paranoid)"
        raise StackError(
            f"perf record failed (exit {rec.returncode}): {rec.stderr.strip()}{hint}"
        )

    if use_sudo and data_path.exists():
        subprocess.run(
            ["sudo", "-n", "chown", f"{os.getuid()}:{os.getgid()}", str(data_path)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )

    script_cmd = [
        *prefix,
        "perf",
        "script",
        "-f",
        "-i",
        str(data_path),
        "-F",
        "comm,tid,time,period,event,ip,sym,dso",
        "--no-inline",
    ]
    scr = subprocess.run(script_cmd, capture_output=True, text=True, check=False)
    if scr.returncode != 0:
        raise StackError(
            f"perf script failed (exit {scr.returncode}): {scr.stderr.strip()}"
        )
    stacks_path.write_text(scr.stdout, encoding="utf-8")
    return stacks_path


def _capture_macos(
    pid: int, duration: float, out_prefix: Path, interval_ms: int
) -> Path:
    if not shutil.which("sample"):
        raise StackError("macOS `sample` tool is not available on PATH")
    stacks_path = Path(f"{out_prefix}.stacks.txt")
    stacks_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "sample",
        str(pid),
        str(max(1, round(duration))),
        str(interval_ms),
        "-mayDie",
        "-file",
        str(stacks_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0 or not stacks_path.exists():
        raise StackError(
            f"sample failed (exit {proc.returncode}): {proc.stderr.strip() or proc.stdout.strip()}"
        )
    return stacks_path


def run_capture(args: argparse.Namespace) -> int:
    command = list(args.command)
    if command and command[0] == "--":
        command = command[1:]
    if args.pid is not None and command:
        raise StackError("pass either --pid or a command to launch, not both")
    if args.pid is None and not command:
        raise StackError("pass either --pid PID or -- <command ...>")
    if not (sys.platform.startswith("linux") or sys.platform == "darwin"):
        raise StackError(
            f"capture is only supported on Linux and macOS (got {sys.platform})"
        )

    out_prefix = Path(args.out)

    def _sleep_warmup(check_alive: Any) -> None:
        if args.warmup <= 0:
            return
        deadline = time.monotonic() + args.warmup
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return
            time.sleep(min(0.2, remaining))
            check_alive()

    def do_record(pid: int, check_alive: Any) -> Path:
        _sleep_warmup(check_alive)
        if sys.platform.startswith("linux"):
            return _capture_linux(
                pid, args.duration, out_prefix, args.freq, args.unwinder, args.sudo
            )
        return _capture_macos(pid, args.duration, out_prefix, args.sample_interval_ms)

    if args.pid is not None:
        target_pid = args.pid

        def check_attached() -> None:
            try:
                os.kill(target_pid, 0)
            except ProcessLookupError as exc:
                raise StackError(
                    f"attached process {target_pid} exited during warmup"
                ) from exc
            except PermissionError:
                pass

        stacks_path = do_record(target_pid, check_attached)
        captured_pid = target_pid
    else:
        script_dir = str(Path(__file__).resolve().parent)
        if script_dir not in sys.path:
            sys.path.insert(0, script_dir)
        import measure

        cfg = measure.MeasureConfig(
            command=command,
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
        )
        try:
            with measure.TargetLauncher(cfg) as launcher:
                launcher.wait_ready()
                captured_pid = launcher.pid

                def check_launched() -> None:
                    if launcher.proc is not None and launcher.proc.poll() is not None:
                        raise StackError(
                            f"target exited with code {launcher.proc.returncode} during warmup\n"
                            + launcher.read_log_tail()
                        )

                stacks_path = do_record(launcher.pid, check_launched)
        except measure.MeasurementError as exc:
            raise StackError(str(exc)) from exc

    raw_text = stacks_path.read_text(encoding="utf-8", errors="replace")
    if not raw_text.strip():
        fmt = "perf" if sys.platform.startswith("linux") else "sample"
        samples: list[StackSample] = []
    else:
        fmt, samples = load_samples(stacks_path)
    threads = analyze_threads(samples)
    total_count = sum(s.weight for s in samples) if fmt == "sample" else len(samples)
    payload = {
        "pid": captured_pid,
        "format": fmt,
        "stacks_file": str(stacks_path),
        "total_samples": total_count,
        "threads": threads,
    }
    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print(
            f"Captured {total_count} samples ({fmt}) for pid {captured_pid} -> {stacks_path}"
        )
        for row in threads[:20]:
            count_label = (
                f"samples={row['weight']:<6} (paths={row['samples']})"
                if fmt == "sample"
                else f"samples={row['samples']:<6}"
            )
            print(
                f"  tid={row['tid']:<8} {row['share_pct']:6.2f}%  {count_label}  {row['comm']}"
            )
    return 0


def run_analyze(args: argparse.Namespace) -> int:
    sub = args.analyze_cmd
    if sub == "diff":
        _, before_all = load_samples(args.before, fmt=args.format)
        _, after_all = load_samples(args.after, fmt=args.format)
        before = filter_thread(before_all, args.thread_before)
        after = filter_thread(after_all, args.thread_after)
        res = analyze_diff(before, after, mode=args.mode, limit=args.limit)
        if args.json:
            print(json.dumps(res, indent=2))
        else:
            print(f"Stack diff ({res['mode']} share, percentage points):")
            for row in res["deltas"]:
                print(
                    f"  {row['delta_pp']:+7.2f} pp  ({row['before_pct']:5.2f}% -> {row['after_pct']:5.2f}%)  {row['symbol']}"
                )
        return 0

    detected_fmt, all_samples = load_samples(args.file, fmt=args.format)
    selected = filter_thread(all_samples, getattr(args, "thread", None))
    if not selected:
        raise StackError("no samples matched file/thread filter")

    if sub == "threads":
        rows = analyze_threads(all_samples)
        if args.json:
            print(json.dumps({"threads": rows}, indent=2))
        else:
            for row in rows:
                count_label = (
                    f"samples={row['weight']:<6} (paths={row['samples']})"
                    if detected_fmt == "sample"
                    else f"samples={row['samples']:<6}"
                )
                print(
                    f"  tid={row['tid']:<8} {row['share_pct']:6.2f}%  {count_label}  {row['comm']}"
                )
        return 0

    if sub == "tree":
        res = analyze_tree(
            selected, root=args.root, depth=args.depth, min_pct=args.min_pct
        )
        if args.json:
            print(json.dumps(res, indent=2))
        else:
            print(
                f"under {res['root']!r}: {res['under_share_pct']:.2f}% of selected samples"
            )
            for node in res["nodes"]:
                indent = "  " * (node["depth"] - 1)
                print(f"{indent}{node['share_of_root_pct']:6.2f}%  {node['symbol']}")
        return 0

    if sub == "hotspots":
        res = analyze_hotspots(
            selected,
            scale_ms=args.scale_ms,
            under=args.under,
            without=args.without,
            limit=args.limit,
        )
        if args.json:
            print(json.dumps(res, indent=2))
        else:
            if args.scale_ms is not None:
                print(
                    f"selected: {res['selected_ms_per_sec']:.2f} ms/s of {args.scale_ms:.2f} ms/s "
                    f"({res['selected_share_pct']:.2f}%)"
                )
            else:
                print(f"selected: {res['selected_share_pct']:.2f}% of samples")
            for row in res["hotspots"]:
                if "ms_per_sec" in row:
                    print(
                        f"  {row['ms_per_sec']:6.2f} ms/s  ({row['share_pct']:5.2f}%)  {row['symbol']}"
                    )
                else:
                    print(f"  {row['share_pct']:6.2f}%  {row['symbol']}")
        return 0

    if sub == "bursts":
        res = analyze_bursts(selected, gap_ms=args.gap_ms, long_ms=args.long_ms)
        if args.json:
            print(json.dumps(res, indent=2))
        else:
            print(
                f"{res['samples']} samples over {res['span_seconds']:.2f}s in {res['total_bursts']} bursts "
                f"(gap>{res['gap_ms']}ms, long>={res['long_ms']}ms)"
            )
            lb = res["long_bursts"]
            sb = res["short_bursts"]
            print(
                f"  long bursts:  {lb['per_sec']:.2f}/s ({lb['count']} total), {lb['share_pct']:.2f}% of weight"
            )
            print(
                f"  short bursts: {sb['per_sec']:.2f}/s ({sb['count']} total), {sb['share_pct']:.2f}% of weight"
            )
        return 0

    if sub == "buckets":
        rules = [parse_bucket_rule(r) for r in args.rule]
        res = analyze_buckets(selected, rules=rules, scale_ms=args.scale_ms)
        if args.json:
            print(json.dumps(res, indent=2))
        else:
            for row in res["buckets"]:
                if "ms_per_sec" in row:
                    print(
                        f"  {row['share_pct']:6.2f}%  {row['ms_per_sec']:6.2f} ms/s  {row['bucket']}"
                    )
                else:
                    print(f"  {row['share_pct']:6.2f}%  {row['bucket']}")
        return 0

    raise StackError(f"unknown analyze subcommand: {sub!r}")


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Capture (Linux perf / macOS sample) and analyze CPU call stacks."
    )
    top = parser.add_subparsers(dest="cmd", required=True)

    cap = top.add_parser(
        "capture", help="Record CPU stacks for a live process or launched command."
    )
    cap.add_argument(
        "--out", required=True, help="Output file prefix (writes <out>.stacks.txt)."
    )
    cap.add_argument("--pid", type=int, default=None, help="Attach to existing PID.")
    cap.add_argument(
        "--warmup", type=float, default=5.0, help="Warm-up seconds (default: 5)."
    )
    cap.add_argument(
        "--duration", type=float, default=15.0, help="Capture seconds (default: 15)."
    )
    cap.add_argument(
        "--freq",
        type=int,
        default=999,
        help="Linux perf sample frequency Hz (default: 999).",
    )
    cap.add_argument(
        "--unwinder",
        choices=("fp", "dwarf"),
        default="fp",
        help="Linux perf unwinder (default: fp).",
    )
    cap.add_argument(
        "--sudo", action="store_true", help="Run Linux perf via `sudo -n`."
    )
    cap.add_argument(
        "--sample-interval-ms",
        type=int,
        default=1,
        help="macOS sample interval in ms (default: 1).",
    )
    cap.add_argument("--mode", choices=("plain", "pty", "xvfb"), default="plain")
    cap.add_argument("--cols", type=int, default=160)
    cap.add_argument("--rows", type=int, default=55)
    cap.add_argument("--screen", default="1600x1000x24")
    cap.add_argument("--display", type=int, default=None)
    cap.add_argument("--isolate-env", action="store_true")
    cap.add_argument("--isolate-home", action="store_true")
    cap.add_argument("--cwd", default=None)
    cap.add_argument("--env", action="append", default=[])
    cap.add_argument("--unset-env", action="append", default=[])
    cap.add_argument("--ready-cmd", default=None)
    cap.add_argument("--ready-window", default=None)
    cap.add_argument("--ready-timeout", type=float, default=30.0)
    cap.add_argument("--json", action="store_true")
    cap.add_argument("command", nargs=argparse.REMAINDER)

    ana = top.add_parser(
        "analyze", help="Analyze captured Linux perf script or macOS sample stacks."
    )
    ana_sub = ana.add_subparsers(dest="analyze_cmd", required=True)

    def add_common_ana(p: argparse.ArgumentParser, with_thread: bool = True) -> None:
        p.add_argument("file", help="Path to captured stacks file.")
        if with_thread:
            p.add_argument(
                "--thread", default=None, help="Filter by exact TID or comm substring."
            )
        p.add_argument("--format", choices=("auto", "perf", "sample"), default="auto")
        p.add_argument("--json", action="store_true")

    p_threads = ana_sub.add_parser(
        "threads", help="List sample counts and share per thread."
    )
    add_common_ana(p_threads, with_thread=False)

    p_tree = ana_sub.add_parser(
        "tree", help="Print inclusive call tree under a matching symbol."
    )
    add_common_ana(p_tree)
    p_tree.add_argument(
        "--root", required=True, help="Substring matching root function."
    )
    p_tree.add_argument("--depth", type=int, default=6)
    p_tree.add_argument("--min-pct", type=float, default=1.5)

    p_hot = ana_sub.add_parser("hotspots", help="Print exclusive self-time hotspots.")
    add_common_ana(p_hot)
    p_hot.add_argument(
        "--scale-ms",
        type=float,
        default=None,
        help="Scale shares to ms/s (e.g. 14 for 1.4%% CPU).",
    )
    p_hot.add_argument(
        "--under", default="", help="Only count stacks containing this substring."
    )
    p_hot.add_argument(
        "--without",
        action="append",
        default=[],
        help="Exclude stacks containing this substring.",
    )
    p_hot.add_argument("--limit", type=int, default=30)

    p_bursts = ana_sub.add_parser(
        "bursts", help="Group timestamped perf samples into work bursts."
    )
    add_common_ana(p_bursts)
    p_bursts.add_argument(
        "--gap-ms",
        type=float,
        default=4.0,
        help="Gap between bursts in ms (default: 4).",
    )
    p_bursts.add_argument(
        "--long-ms",
        type=float,
        default=3.0,
        help="Long-burst threshold in ms (default: 3).",
    )

    p_buckets = ana_sub.add_parser(
        "buckets", help="Attribute samples to ordered stage rules."
    )
    add_common_ana(p_buckets)
    p_buckets.add_argument(
        "--rule",
        action="append",
        required=True,
        metavar="LABEL=SUBSTR[,SUBSTR...]",
        help="Ordered classification rule (repeatable).",
    )
    p_buckets.add_argument("--scale-ms", type=float, default=None)

    p_diff = ana_sub.add_parser(
        "diff", help="Diff symbol shares between two stack captures."
    )
    p_diff.add_argument("before", help="Baseline stacks file.")
    p_diff.add_argument("after", help="Candidate stacks file.")
    p_diff.add_argument("--thread-before", default=None)
    p_diff.add_argument("--thread-after", default=None)
    p_diff.add_argument("--mode", choices=("self", "inclusive"), default="self")
    p_diff.add_argument("--limit", type=int, default=25)
    p_diff.add_argument("--format", choices=("auto", "perf", "sample"), default="auto")
    p_diff.add_argument("--json", action="store_true")

    return parser


def main(argv: list[str] | None = None) -> int:
    def _handle_sig(signum: int, _frame: Any) -> None:
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)

    parser = build_arg_parser()
    args = parser.parse_args(argv)
    try:
        if args.cmd == "capture":
            return run_capture(args)
        if args.cmd == "analyze":
            return run_analyze(args)
    except (StackError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
