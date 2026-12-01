"""Unit and real-git integration tests for sweep.py (series and bisect)."""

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

import fixtures
import measure
import sweep


class TestSweepUnit(unittest.TestCase):
    def test_sample_revisions_preserves_endpoints(self) -> None:
        revs = ["a", "b", "c", "d", "e", "f"]
        self.assertEqual(sweep.sample_revisions(revs, 1), revs)
        self.assertEqual(sweep.sample_revisions(revs, 2), ["a", "c", "e", "f"])
        self.assertEqual(sweep.sample_revisions(revs, 3), ["a", "d", "f"])
        self.assertEqual(sweep.sample_revisions(["a", "b"], 5), ["a", "b"])

    def test_parse_and_classify_metrics(self) -> None:
        self.assertEqual(
            sweep.parse_metric_value("peak_rss_bytes", "30MB"), 30_000_000.0
        )
        self.assertEqual(sweep.parse_metric_value("cpu_pct", "5.5%"), 5.5)
        self.assertEqual(sweep.classify_metric(35_000_000, 30_000_000, "above"), "bad")
        self.assertEqual(sweep.classify_metric(25_000_000, 30_000_000, "above"), "good")
        self.assertEqual(sweep.classify_metric(2.0, 5.0, "below"), "bad")
        self.assertAlmostEqual(
            sweep.aggregate_values([10.0, 30.0, 20.0], "median"), 20.0
        )
        self.assertAlmostEqual(sweep.aggregate_values([10.0, 30.0, 20.0], "min"), 10.0)
        self.assertAlmostEqual(sweep.aggregate_values([10.0, 30.0, 20.0], "max"), 30.0)

        with self.assertRaises(measure.MeasurementError):
            sweep.parse_metric_value("peak_rss_bytes", "bogus")

    def test_render_template_preserves_shell_braces_and_hashes_build_cache(
        self,
    ) -> None:
        rendered = sweep.render_template(
            "DIR=${HOME}/bin && awk '{print $1}' && cp {worktree}/a {out_dir}/{short_rev}",
            Path("/wt"),
            "1234567890abcdef",
            Path("/out"),
            Path("/cache"),
        )
        self.assertEqual(
            rendered,
            "DIR=${HOME}/bin && awk '{print $1}' && cp /wt/a /out/1234567",
        )
        d1 = sweep.build_out_dir(Path("/cache"), "abc", "cargo build --release")
        d2 = sweep.build_out_dir(
            Path("/cache"), "abc", "cargo build --profile profiling"
        )
        self.assertNotEqual(d1, d2)

    def test_bisect_rejects_wrong_platform_metric_upfront(self) -> None:
        wrong_metric = (
            "peak_footprint_bytes"
            if sys.platform.startswith("linux")
            else "peak_pss_bytes"
        )
        with self.assertRaises(sweep.FatalSweepError):
            sweep._validate_sweep_env("plain", "echo hi", metric=wrong_metric)

    def test_bisect_step_aborts_128_on_fatal_error(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        bad_cfg = tmp / "bad.json"
        bad_cfg.write_text("{not valid json", encoding="utf-8")
        self.assertEqual(sweep.run_bisect_step(str(bad_cfg)), 128)


class TestSweepGitIntegration(unittest.TestCase):
    def _run_sweep(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(SCRIPTS_DIR / "sweep.py"), *args],
            capture_output=True,
            text=True,
            check=False,
        )

    def _worktree_count(self, repo: Path) -> int:
        proc = subprocess.run(
            ["git", "-C", str(repo), "worktree", "list", "--porcelain"],
            capture_output=True,
            text=True,
            check=True,
        )
        return sum(
            1 for line in proc.stdout.splitlines() if line.startswith("worktree ")
        )

    def test_series_sweep_skips_broken_preserves_dirty_repo_and_uses_cache(
        self,
    ) -> None:
        repo, shas = fixtures.factory_git_regression_repo(self)
        # Leave dirty tracked edit + untracked file in the caller's repo
        dirty_file = repo / "UNTRACKED.txt"
        dirty_file.write_text("do-not-touch\n", encoding="utf-8")
        (repo / "app.py").write_text("# local dirty edit\n", encoding="utf-8")

        cache_dir = fixtures.factory_temp_dir(self, prefix="sweep-cache-")
        proc = self._run_sweep(
            "series",
            "--repo",
            str(repo),
            "--revs",
            shas["c1"],
            shas["c5"],
            shas["c4"],
            "--build-cmd",
            f"{sys.executable} build.py {{out_dir}}",
            "--run-cmd",
            f"{sys.executable} {{out_dir}}/app.py",
            "--cache-dir",
            str(cache_dir),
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
            "--json",
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        by_sha = {row["sha"]: row for row in data["revisions"]}
        self.assertEqual(by_sha[shas["c1"]]["status"], "ok")
        self.assertEqual(by_sha[shas["c5"]]["status"], "build_failed")
        self.assertEqual(by_sha[shas["c4"]]["status"], "ok")
        self.assertGreater(
            by_sha[shas["c4"]]["median_peak_rss_bytes"]
            - by_sha[shas["c1"]]["median_peak_rss_bytes"],
            25_000_000,
        )

        # Caller's dirty state untouched and temporary worktree cleaned up
        self.assertEqual(dirty_file.read_text(encoding="utf-8"), "do-not-touch\n")
        self.assertEqual(
            (repo / "app.py").read_text(encoding="utf-8"), "# local dirty edit\n"
        )
        self.assertEqual(self._worktree_count(repo), 1)

        # Second run with same --cache-dir should hit build cache
        proc2 = self._run_sweep(
            "series",
            "--repo",
            str(repo),
            "--revs",
            shas["c1"],
            shas["c4"],
            "--build-cmd",
            f"{sys.executable} build.py {{out_dir}}",
            "--run-cmd",
            f"{sys.executable} {{out_dir}}/app.py",
            "--cache-dir",
            str(cache_dir),
            "--repeats",
            "1",
            "--warmup",
            "0.15",
            "--duration",
            "0.3",
            "--interval",
            "0.15",
            "--json",
        )
        self.assertEqual(proc2.returncode, 0, proc2.stderr)
        data2 = json.loads(proc2.stdout)
        for row in data2["revisions"]:
            self.assertIn("cache hit", row["build_message"])

    def test_bisect_skips_broken_commit_and_isolates_culprit_with_threshold(
        self,
    ) -> None:
        repo, shas = fixtures.factory_git_regression_repo(self)
        proc = self._run_sweep(
            "bisect",
            "--repo",
            str(repo),
            "--good",
            shas["c1"],
            "--bad",
            shas["c6"],
            "--metric",
            "peak_rss_bytes",
            "--threshold",
            "32MB",
            "--build-cmd",
            f"{sys.executable} build.py {{out_dir}}",
            "--run-cmd",
            f"{sys.executable} {{out_dir}}/app.py",
            "--warmup",
            "0.2",
            "--duration",
            "0.4",
            "--interval",
            "0.2",
            "--json",
        )
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)
        data = json.loads(proc.stdout)
        self.assertEqual(data["status"], "found")
        self.assertEqual(data["first_bad_commit"]["sha"], shas["c4"])
        self.assertTrue(
            any(
                step["verdict"] == "skip" and step["sha"] == shas["c5"]
                for step in data["steps"]
            )
        )
        self.assertEqual(self._worktree_count(repo), 1)

    def test_bisect_reports_ambiguous_candidates_when_skip_is_adjacent(self) -> None:
        repo, shas = fixtures.factory_git_regression_repo(self, broken_adjacent=True)
        proc = self._run_sweep(
            "bisect",
            "--repo",
            str(repo),
            "--good",
            shas["c1"],
            "--bad",
            shas["c6"],
            "--metric",
            "peak_rss_bytes",
            "--threshold",
            "32MB",
            "--build-cmd",
            f"{sys.executable} build.py {{out_dir}}",
            "--run-cmd",
            f"{sys.executable} {{out_dir}}/app.py",
            "--warmup",
            "0.15",
            "--duration",
            "0.3",
            "--interval",
            "0.15",
            "--json",
        )
        self.assertEqual(proc.returncode, 2)
        data = json.loads(proc.stdout)
        self.assertEqual(data["status"], "ambiguous_skips")
        cand_shas = {c["sha"] for c in data["candidate_commits"]}
        self.assertEqual(cand_shas, {shas["c3"], shas["c4"]})
        self.assertEqual(self._worktree_count(repo), 1)

    def test_bisect_auto_baseline_with_max_delta_and_single_commit_range(self) -> None:
        repo, shas = fixtures.factory_git_regression_repo(self)
        proc = self._run_sweep(
            "bisect",
            "--repo",
            str(repo),
            "--good",
            shas["c1"],
            "--bad",
            shas["c6"],
            "--metric",
            "peak_rss_bytes",
            "--max-delta",
            "20MB",
            "--repeats",
            "1",
            "--build-cmd",
            f"{sys.executable} build.py {{out_dir}}",
            "--run-cmd",
            f"{sys.executable} {{out_dir}}/app.py",
            "--warmup",
            "0.2",
            "--duration",
            "0.35",
            "--interval",
            "0.15",
            "--json",
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        self.assertEqual(data["status"], "found")
        self.assertIsNotNone(data["baseline_value"])
        self.assertEqual(data["first_bad_commit"]["sha"], shas["c4"])

        # Direct parent range (c1 -> c2 is good, c3 -> c4 is 1-commit jump)
        proc_direct = self._run_sweep(
            "bisect",
            "--repo",
            str(repo),
            "--good",
            shas["c3"],
            "--bad",
            shas["c4"],
            "--metric",
            "peak_rss_bytes",
            "--threshold",
            "32MB",
            "--run-cmd",
            f"{sys.executable} {{worktree}}/app.py",
            "--warmup",
            "0.15",
            "--duration",
            "0.3",
            "--interval",
            "0.15",
            "--json",
        )
        self.assertEqual(proc_direct.returncode, 0, proc_direct.stderr)
        data_direct = json.loads(proc_direct.stdout)
        self.assertEqual(data_direct["status"], "found")
        self.assertEqual(data_direct["first_bad_commit"]["sha"], shas["c4"])


if __name__ == "__main__":
    unittest.main()
