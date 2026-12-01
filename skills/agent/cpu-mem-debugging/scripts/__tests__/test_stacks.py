"""Unit and capability-gated smoke tests for stacks.py (Linux perf + macOS sample)."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
SCRIPTS_DIR = TESTS_DIR.parent
for p in (str(TESTS_DIR), str(SCRIPTS_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import fixtures
import stacks


class TestStacksAnalysis(unittest.TestCase):
    def test_perf_script_parsing_and_all_analyzers(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        perf_file = fixtures.factory_write_file(
            tmp / "before.stacks.txt", fixtures.SAMPLE_PERF_SCRIPT
        )
        after_file = fixtures.factory_write_file(
            tmp / "after.stacks.txt", fixtures.SAMPLE_PERF_SCRIPT_AFTER
        )

        fmt, samples = stacks.load_samples(perf_file)
        self.assertEqual(fmt, "perf")
        self.assertEqual(len(samples), 5)

        threads = stacks.analyze_threads(samples)
        self.assertEqual(threads[0]["tid"], "1001")
        self.assertEqual(threads[0]["comm"], "myapp main")
        self.assertEqual(threads[0]["weight"], 450)
        self.assertEqual(threads[1]["tid"], "1002")

        main_samples = stacks.filter_thread(samples, "1001")
        self.assertEqual(len(main_samples), 4)
        self.assertEqual(len(stacks.filter_thread(samples, "worker")), 1)

        tree = stacks.analyze_tree(
            main_samples, root="event_loop", depth=4, min_pct=1.0
        )
        self.assertAlmostEqual(tree["under_share_pct"], 100.0)
        # Verify strict DFS parent-child ordering (children of render_frame appear directly under it,
        # never below later depth-1 siblings like epoll_pwait).
        self.assertEqual(
            [(n["depth"], n["symbol"]) for n in tree["nodes"]],
            [
                (1, "render_frame"),
                (2, "paint_scene"),
                (2, "layout_node"),
                (1, "__vdso_clock_gettime"),
                (1, "epoll_pwait"),
            ],
        )
        symbols = {n["symbol"]: n["share_of_root_pct"] for n in tree["nodes"]}
        self.assertAlmostEqual(symbols["render_frame"], round(300 / 450 * 100, 2))
        self.assertAlmostEqual(symbols["paint_scene"], round(200 / 450 * 100, 2))

        hot = stacks.analyze_hotspots(
            main_samples, scale_ms=45.0, under="event_loop", without=["epoll_pwait"]
        )
        self.assertAlmostEqual(hot["selected_ms_per_sec"], 40.0)
        self.assertEqual(hot["hotspots"][0]["symbol"], "paint_scene")

        bursts = stacks.analyze_bursts(main_samples, gap_ms=4.0, long_ms=3.0)
        self.assertEqual(bursts["total_bursts"], 2)
        self.assertEqual(bursts["long_bursts"]["count"], 1)  # 100.000..100.005 = 5 ms
        self.assertEqual(bursts["short_bursts"]["count"], 1)  # isolated 100.050

        buckets = stacks.analyze_buckets(
            main_samples,
            rules=[("draw", ["render_frame"]), ("wait", ["epoll_pwait"])],
            scale_ms=45.0,
        )
        by_bucket = {b["bucket"]: b["weight"] for b in buckets["buckets"]}
        self.assertEqual(by_bucket["draw"], 300)
        self.assertEqual(by_bucket["wait"], 50)
        self.assertEqual(by_bucket["unmatched in [vdso]"], 100)

        _, after_samples = stacks.load_samples(after_file)
        diff = stacks.analyze_diff(main_samples, after_samples, mode="self")
        by_sym = {r["symbol"]: r["delta_pp"] for r in diff["deltas"]}
        self.assertGreater(by_sym["paint_scene"], 30.0)
        self.assertLess(by_sym["__vdso_clock_gettime"], -20.0)

    def test_macos_sample_parsing_and_self_vs_inclusive_counts(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        sample_file = fixtures.factory_write_file(
            tmp / "mac.stacks.txt", fixtures.SAMPLE_MACOS_SAMPLE
        )

        fmt, samples = stacks.load_samples(sample_file)
        self.assertEqual(fmt, "sample")

        threads = stacks.analyze_threads(samples)
        self.assertEqual(threads[0]["tid"], "12345")
        self.assertEqual(threads[0]["weight"], 2500)
        self.assertEqual(threads[1]["tid"], "67890")
        self.assertEqual(threads[1]["weight"], 1000)

        main_samples = stacks.filter_thread(samples, "12345")
        tree = stacks.analyze_tree(
            main_samples, root="event_loop", depth=4, min_pct=1.0
        )
        self.assertAlmostEqual(tree["under_share_pct"], 80.0)  # 2000 / 2500
        symbols = {n["symbol"]: n["share_of_root_pct"] for n in tree["nodes"]}
        self.assertAlmostEqual(symbols["render_frame"], 75.0)  # 1500 / 2000
        self.assertAlmostEqual(symbols["layout_node"], 60.0)  # 1200 / 2000

        hot = stacks.analyze_hotspots(main_samples)
        self.assertEqual(hot["hotspots"][0]["symbol"], "layout_node")
        self.assertAlmostEqual(hot["hotspots"][0]["share_pct"], 48.0)  # 1200 / 2500

        # macOS sample lacks per-sample timestamps -> bursts must report clean error
        with self.assertRaises(stacks.StackError):
            stacks.analyze_bursts(main_samples)

    def test_perf_cpu_column_pid_tid_and_macos_debug_frames(self) -> None:
        perf_with_cpu = (
            "myapp 900/901 [003] 10.500000: 1000 cycles:P:\n"
            "\t 7f0001 hot_fn+0x10 (/bin/myapp)\n"
        )
        self.assertEqual(stacks.detect_format(perf_with_cpu), "perf")
        parsed = stacks.parse_perf_script(perf_with_cpu)
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0].tid, "901")
        self.assertEqual(parsed[0].weight, 1000)

        mac_debug = (
            "Call graph:\n"
            "    100 Thread_42: main\n"
            "    + 60 render_frame  (in myapp) + 84  [0x1045a1880]  render.rs:120\n"
            "    + 40 ???  (in Remote Buddy)  load address 0x1000 + 0x1315  [0x2315]\n"
        )
        mac_samples = stacks.parse_macos_sample(mac_debug)
        self.assertEqual(mac_samples[0].frames[0], "render_frame (myapp)")
        self.assertEqual(mac_samples[1].frames[0], "??? (Remote Buddy)")
        self.assertEqual(stacks.file_of_frame(mac_samples[0].frames[0]), "myapp")
        self.assertEqual(stacks.file_of_frame(mac_samples[1].frames[0]), "Remote Buddy")

    def test_cli_analyze_subcommands_json(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        perf_file = fixtures.factory_write_file(
            tmp / "perf.stacks.txt", fixtures.SAMPLE_PERF_SCRIPT
        )
        proc = subprocess.run(
            [
                sys.executable,
                str(SCRIPTS_DIR / "stacks.py"),
                "analyze",
                "buckets",
                str(perf_file),
                "--thread",
                "1001",
                "--rule",
                "draw=render_frame",
                "--json",
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        self.assertEqual(data["buckets"][0]["bucket"], "draw")

    def test_capability_gated_live_capture_smoke(self) -> None:
        if sys.platform.startswith("linux"):
            if not shutil.which("perf"):
                self.skipTest("perf not installed")
            tmp = fixtures.factory_temp_dir(self)
            probe_data = tmp / "probe.data"
            use_sudo = False
            probe_direct = subprocess.run(
                ["perf", "record", "-o", str(probe_data), "--", "true"],
                capture_output=True,
                check=False,
            )
            if (
                probe_direct.returncode != 0
                or not probe_data.exists()
                or probe_data.stat().st_size == 0
            ):
                probe_data.unlink(missing_ok=True)
                probe_sudo = subprocess.run(
                    [
                        "sudo",
                        "-n",
                        "perf",
                        "record",
                        "-o",
                        str(probe_data),
                        "--",
                        "true",
                    ],
                    capture_output=True,
                    check=False,
                )
                if (
                    probe_sudo.returncode != 0
                    or not probe_data.exists()
                    or probe_data.stat().st_size == 0
                ):
                    self.skipTest("perf record unavailable without interactive sudo")
                subprocess.run(
                    ["sudo", "-n", "rm", "-f", str(probe_data)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )
                use_sudo = True
            else:
                probe_data.unlink(missing_ok=True)
            out_prefix = tmp / "cap"
            cmd = [
                sys.executable,
                str(SCRIPTS_DIR / "stacks.py"),
                "capture",
                "--out",
                str(out_prefix),
                "--warmup",
                "0.1",
                "--duration",
                "0.5",
                "--freq",
                "199",
                "--json",
            ]
            if use_sudo:
                cmd.append("--sudo")
            cmd.extend(
                [
                    "--",
                    sys.executable,
                    "-c",
                    "import time; end=time.monotonic()+5; x=0\nwhile time.monotonic()<end: x=(x+1)&0xFFFF\n",
                ]
            )
            proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertTrue((tmp / "cap.stacks.txt").exists())
            data = json.loads(proc.stdout)
            self.assertGreater(data["total_samples"], 0)
        elif sys.platform == "darwin":
            if not shutil.which("sample"):
                self.skipTest("macOS sample tool not installed")
            tmp = fixtures.factory_temp_dir(self)
            out_prefix = tmp / "cap"
            proc = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPTS_DIR / "stacks.py"),
                    "capture",
                    "--out",
                    str(out_prefix),
                    "--warmup",
                    "0.1",
                    "--duration",
                    "1",
                    "--json",
                    "--",
                    sys.executable,
                    "-c",
                    "import time; end=time.monotonic()+5; x=0\nwhile time.monotonic()<end: x=(x+1)&0xFFFF\n",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertTrue((tmp / "cap.stacks.txt").exists())
        else:
            self.skipTest(f"unsupported platform {sys.platform}")


if __name__ == "__main__":
    unittest.main()
