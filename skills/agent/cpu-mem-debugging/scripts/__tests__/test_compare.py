"""Unit and live-workload integration tests for compare.py."""

from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
SCRIPTS_DIR = TESTS_DIR.parent
for p in (str(TESTS_DIR), str(SCRIPTS_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import compare
import fixtures
import measure


class TestCompareUnit(unittest.TestCase):
    def test_parse_candidate_spec(self) -> None:
        name, cmd = compare.parse_candidate_spec(
            "after=/usr/bin/env python3 -c 'print(1)'"
        )
        self.assertEqual(name, "after")
        self.assertEqual(cmd, ["/usr/bin/env", "python3", "-c", "print(1)"])
        with self.assertRaises(measure.MeasurementError):
            compare.parse_candidate_spec("missing_equals")
        with self.assertRaises(measure.MeasurementError):
            compare.parse_candidate_spec("=cmd")

    def test_build_schedule_mirrored_and_alternating(self) -> None:
        self.assertEqual(
            compare.build_schedule(["A", "B"], 2, "mirrored"), ["A", "B", "B", "A"]
        )
        self.assertEqual(
            compare.build_schedule(["A", "B", "C"], 2, "mirrored"),
            ["A", "B", "C", "C", "B", "A"],
        )
        self.assertEqual(
            compare.build_schedule(["A", "B"], 3, "alternating"),
            ["A", "B", "A", "B", "A", "B"],
        )

    def test_summarize_and_memmap_diff(self) -> None:
        def make_rep(cpu: float, rss: int, heap: int, gpu: int) -> dict:
            return {
                "cpu": {"total_pct": cpu},
                "memory": {
                    "peak_rss_bytes": rss,
                    "peak_pss_bytes": rss - 1000,
                    "peak_footprint_bytes": None,
                    "rss_growth_bytes": 100,
                },
                "memmap": {
                    "categories": {
                        "heap": {"rss_bytes": heap},
                        "graphics": {"rss_bytes": gpu},
                    },
                    "top_mappings": [
                        {"name": "[heap]", "category": "heap", "rss_bytes": heap},
                        {
                            "name": "libvulkan.so",
                            "category": "graphics",
                            "rss_bytes": gpu,
                        },
                    ],
                },
            }

        runs = [
            {
                "index": 1,
                "candidate": "old",
                "report": make_rep(2.0, 50_000_000, 20_000_000, 0),
            },
            {
                "index": 2,
                "candidate": "new",
                "report": make_rep(3.0, 150_000_000, 25_000_000, 95_000_000),
            },
            {
                "index": 3,
                "candidate": "new",
                "report": make_rep(3.4, 152_000_000, 25_000_000, 97_000_000),
            },
            {
                "index": 4,
                "candidate": "old",
                "report": make_rep(2.2, 52_000_000, 20_000_000, 0),
            },
        ]
        res = compare.summarize_comparison(["old", "new"], runs, "old", "mirrored", 2)
        delta = res["deltas_vs_baseline"]["new"]
        self.assertAlmostEqual(delta["peak_rss_bytes"]["delta"], 100_000_000.0)
        mm_cats = {
            c["category"]: c["delta_bytes"] for c in delta["memmap_diff"]["categories"]
        }
        self.assertEqual(mm_cats["graphics"], 96_000_000)
        text = compare.format_human_comparison(res)
        self.assertIn("#1  old", text)
        self.assertIn("#4  old", text)
        self.assertIn("libvulkan.so", text)
        self.assertIn("Growth", text)

        # Bad shell quoting in --candidate raises MeasurementError (exit 2), not ValueError
        with self.assertRaises(measure.MeasurementError):
            compare.parse_candidate_spec("bad='unclosed")

        # Absent mapping in 2 of 3 runs must pad with 0 -> median is 0, not 10_000_000
        sparse = [
            {
                "memmap": {
                    "categories": {"heap": {"rss_bytes": 10_000_000}},
                    "top_mappings": [
                        {
                            "name": "transient",
                            "category": "files",
                            "rss_bytes": 10_000_000,
                        }
                    ],
                }
            },
            {"memmap": {"categories": {}, "top_mappings": []}},
            {"memmap": {"categories": {}, "top_mappings": []}},
        ]
        cats, maps = compare._extract_memmap_medians(sparse)
        self.assertEqual(cats["heap"], 0.0)
        self.assertEqual(maps[("transient", "files")], 0.0)


class TestCompareIntegration(unittest.TestCase):
    def test_ab_mirrored_comparison_detects_memory_delta(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        small = fixtures.factory_write_file(
            tmp / "small.py",
            "import time\nb = bytearray(6 * 1024 * 1024)\n"
            "for i in range(0, len(b), 4096): b[i] = 1\ntime.sleep(10)\n",
        )
        large = fixtures.factory_write_file(
            tmp / "large.py",
            "import time\nb = bytearray(42 * 1024 * 1024)\n"
            "for i in range(0, len(b), 4096): b[i] = 1\ntime.sleep(10)\n",
        )
        out_json = tmp / "ab.json"
        proc = subprocess.run(
            [
                sys.executable,
                str(SCRIPTS_DIR / "compare.py"),
                "--candidate",
                f"small={sys.executable} {small}",
                "--candidate",
                f"large={sys.executable} {large}",
                "--repeats",
                "2",
                "--order",
                "mirrored",
                "--warmup",
                "0.2",
                "--duration",
                "0.4",
                "--interval",
                "0.2",
                "--memmap",
                "--output",
                str(out_json),
                "--json",
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        self.assertTrue(out_json.exists())
        self.assertEqual(
            [r["candidate"] for r in data["runs"]], ["small", "large", "large", "small"]
        )
        rss_delta = data["deltas_vs_baseline"]["large"]["peak_rss_bytes"]["delta"]
        self.assertGreater(rss_delta, 25_000_000)


if __name__ == "__main__":
    unittest.main()
