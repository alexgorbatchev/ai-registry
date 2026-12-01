"""Unit, live-workload integration, standalone-copy, and Xvfb smoke tests for measure.py."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import unittest
from pathlib import Path
from unittest import mock

TESTS_DIR = Path(__file__).resolve().parent
SCRIPTS_DIR = TESTS_DIR.parent
for p in (str(TESTS_DIR), str(SCRIPTS_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import fixtures
import measure


class TestMeasureParsersAndUnits(unittest.TestCase):
    def test_size_parsing_decimal_and_binary(self) -> None:
        self.assertEqual(measure.parse_size_bytes("100000000"), 100_000_000)
        self.assertEqual(measure.parse_size_bytes("100MB"), 100_000_000)
        self.assertEqual(measure.parse_size_bytes("100MiB"), 100 * 1024 * 1024)
        self.assertEqual(measure.parse_size_bytes("1.5GB"), 1_500_000_000)
        self.assertEqual(measure.parse_size_bytes("512KiB"), 512 * 1024)
        self.assertEqual(measure.parse_binary_size_bytes("64.0M"), 64 * 1024 * 1024)
        self.assertEqual(measure.parse_binary_size_bytes("512K"), 512 * 1024)
        with self.assertRaises(ValueError):
            measure.parse_size_bytes("not-a-size")
        with self.assertRaises(ValueError):
            measure.parse_size_bytes("100ZB")

    def test_parse_proc_stat_with_spaces_and_parens(self) -> None:
        line = "4321 (my (weird) thread) S 1000 4321 4321 0 -1 4194304 0 0 0 0 150 45 12 8 20 0 4 0 99 0 2500\n"
        st = measure.parse_proc_stat(line)
        self.assertEqual(st.pid, 4321)
        self.assertEqual(st.comm, "my (weird) thread")
        self.assertEqual(st.state, "S")
        self.assertEqual(st.ppid, 1000)
        self.assertEqual(st.utime, 150)
        self.assertEqual(st.stime, 45)
        self.assertEqual(st.cutime, 12)
        self.assertEqual(st.cstime, 8)
        self.assertEqual(st.num_threads, 4)
        self.assertEqual(st.rss_pages, 2500)

    def test_parse_linux_smaps_graphics_vs_compiler_llvm(self) -> None:
        gpu_summary = measure.parse_smaps(
            fixtures.SAMPLE_LINUX_SMAPS, exe_path="/usr/local/bin/myapp"
        )
        self.assertEqual(
            gpu_summary.categories["graphics"]["rss_bytes"],
            (20000 + 15000) * 1024,
        )
        self.assertEqual(gpu_summary.categories["heap"]["rss_bytes"], 12000 * 1024)
        self.assertEqual(gpu_summary.categories["anonymous"]["rss_bytes"], 4000 * 1024)
        self.assertEqual(gpu_summary.categories["binary"]["rss_bytes"], 1500 * 1024)
        self.assertEqual(
            gpu_summary.categories["shared_libs"]["rss_bytes"], 1000 * 1024
        )
        self.assertEqual(gpu_summary.categories["stack"]["rss_bytes"], 64 * 1024)
        self.assertEqual(gpu_summary.top_mappings[0].name, "libnvidia-gpucomp.so.595")

        # Without GPU driver mappings, libLLVM stays in shared_libs (not misclassified as graphics).
        cc_summary = measure.parse_smaps(
            fixtures.SAMPLE_LINUX_SMAPS_COMPILER, exe_path="/usr/bin/clang"
        )
        self.assertNotIn("graphics", cc_summary.categories)
        self.assertEqual(
            cc_summary.categories["shared_libs"]["rss_bytes"], 15000 * 1024
        )
        # Unrelated data file sharing the binary basename must not be classified as binary.
        self.assertEqual(
            measure.classify_linux_mapping(
                "/tmp/cache/myapp", exe_path="/usr/local/bin/myapp"
            ),
            "files",
        )
        self.assertEqual(
            measure.classify_linux_mapping(
                "/usr/local/bin/myapp (deleted)",
                exe_path="/usr/local/bin/myapp (deleted)",
            ),
            "binary",
        )

    def test_linux_probe_against_fake_proc_root(self) -> None:
        fake_root = fixtures.factory_fake_proc_root(self)
        probe = measure.LinuxProbe(proc_root=str(fake_root))
        self.assertTrue(probe.is_alive(1000))
        self.assertFalse(probe.is_alive(999999))
        self.assertEqual(probe.list_descendants(1000), [1010])
        self.assertEqual(probe.visible_process_count(), 3)

        threads = probe.read_threads(1000)
        self.assertEqual(set(threads), {1000, 1001})
        self.assertEqual(threads[1001].comm, "worker pool")
        self.assertEqual(probe.read_switches(1000), (750, 15))

        root_mem, cnt_single = probe.read_tree_memory(1000, include_children=False)
        self.assertEqual(cnt_single, 1)
        self.assertEqual(root_mem.rss_bytes, 20480 * 1024)
        self.assertEqual(root_mem.pss_bytes, 15360 * 1024)

        tree_mem, cnt_tree = probe.read_tree_memory(1000, include_children=True)
        self.assertEqual(cnt_tree, 2)
        self.assertEqual(tree_mem.rss_bytes, (20480 + 4096) * 1024)
        self.assertIsNone(
            tree_mem.pss_bytes
        )  # child lacked smaps_rollup -> PSS unknown
        self.assertIsNone(
            tree_mem.private_dirty_bytes
        )  # status fallback must not mislabel RssAnon as Private_Dirty

    def test_linux_reaped_child_warmup_cpu_not_overcounted(self) -> None:
        """Child alive at start (1000 warmup ticks) burns 10 ticks, exits, and is reaped into parent cutime."""
        fake_root = fixtures.factory_fake_proc_root(self)
        probe = measure.LinuxProbe(proc_root=str(fake_root))
        # Seed child 1010 with 1000 warmup ticks and parent 1000 with 0 cutime
        fixtures.factory_write_file(
            fake_root / "1000" / "stat",
            "1000 (parent) S 1 1000 1000 0 -1 4194304 0 0 0 0 100 0 0 0 20 0 1 0 100 0 3000\n",
        )
        fixtures.factory_write_file(
            fake_root / "1010" / "stat",
            "1010 (child) S 1000 1000 1000 0 -1 4194304 0 0 0 0 1000 0 0 0 20 0 1 0 120 0 1000\n",
        )

        # Simulate child exiting + being reaped right after start snapshot (first memory read)
        reaped = {"done": False}
        orig_read_tree = probe.read_tree_memory

        def mutating_read_tree(root_pid: int, include_children: bool):
            res = orig_read_tree(root_pid, include_children)
            if not reaped["done"]:
                reaped["done"] = True
                shutil.rmtree(fake_root / "1010")
                # Parent utime +5, cutime becomes 1010 (child's 1000 warmup + 10 window ticks)
                fixtures.factory_write_file(
                    fake_root / "1000" / "stat",
                    "1000 (parent) S 1 1000 1000 0 -1 4194304 0 0 0 0 105 0 1010 0 20 0 1 0 100 0 3000\n",
                )
            return res

        cfg = measure.MeasureConfig(
            pid=1000, warmup=0.0, duration=0.1, interval=0.1, include_children=True
        )
        with mock.patch.object(
            probe, "read_tree_memory", side_effect=mutating_read_tree
        ):
            rep = measure._measure_linux(1000, cfg, lambda: None, probe=probe)
        # Expected ticks = 5 (parent) + 10 (child in-window) = 15 ticks (~150% over 0.1s),
        # NOT 1015 ticks (~10150% if child warmup were double-counted).
        self.assertLess(rep["cpu"]["total_pct"], 500.0)
        self.assertGreater(rep["cpu"]["total_pct"], 10.0)

    def test_macos_parsers(self) -> None:
        self.assertAlmostEqual(measure.parse_ps_time_seconds("0:01.25"), 1.25)
        self.assertAlmostEqual(measure.parse_ps_time_seconds("1:02:03.50"), 3723.5)
        self.assertAlmostEqual(measure.parse_ps_time_seconds("1-00:00:05"), 86405.0)
        self.assertAlmostEqual(
            measure.parse_macos_ps_time(fixtures.SAMPLE_MACOS_PS_TIME_END) or 0.0, 2.5
        )

        procs = measure.parse_macos_ps_processes(fixtures.SAMPLE_MACOS_PS_PROCS)
        self.assertEqual(procs[100], (1, 12000 * 1024))
        self.assertEqual(procs[201], (200, 2048 * 1024))

        rows = measure.parse_macos_ps_threads(fixtures.SAMPLE_MACOS_PS_THREADS)
        self.assertEqual(len(rows), 2)
        self.assertAlmostEqual(rows[0].cpu_pct, 15.0)
        self.assertAlmostEqual(rows[0].cpu_seconds, 2.0)
        self.assertAlmostEqual(rows[1].cpu_pct, 5.0)

        fp, fp_peak, summary = measure.parse_macos_vmmap_summary(
            fixtures.SAMPLE_MACOS_VMMAP
        )
        self.assertEqual(fp, 64 * 1024 * 1024)
        self.assertEqual(fp_peak, round(72.5 * 1024 * 1024))
        self.assertEqual(summary.categories["heap"]["rss_bytes"], 28 * 1024 * 1024)
        self.assertEqual(summary.categories["graphics"]["rss_bytes"], 24 * 1024 * 1024)
        self.assertEqual(
            summary.categories["shared_libs"]["rss_bytes"], 20 * 1024 * 1024
        )
        self.assertEqual(summary.top_mappings[0].name, "MALLOC_SMALL")

        # Single-line vmmap header with "---" separator must also parse cleanly
        fp1, _, summary1 = measure.parse_macos_vmmap_summary(
            fixtures.SAMPLE_MACOS_VMMAP_SINGLE_LINE
        )
        self.assertEqual(fp1, 40 * 1024 * 1024)
        self.assertEqual(summary1.categories["heap"]["rss_bytes"], 24 * 1024 * 1024)
        self.assertEqual(summary1.categories["graphics"]["rss_bytes"], 12 * 1024 * 1024)

    def test_macos_probe_flow_with_mocked_commands(self) -> None:
        probe = measure.MacOSProbe()
        seen_time: dict[str, int] = {}

        def fake_run_detail(
            cmd: list[str], timeout: float = 10.0
        ) -> tuple[str | None, str]:
            del timeout
            if cmd[:2] == ["ps", "-p"] and cmd[-1] == "state=":
                return "S\n", ""
            if cmd[:2] == ["ps", "-p"] and cmd[-1] == "time=":
                pid_key = cmd[2]
                count = seen_time.get(pid_key, 0)
                seen_time[pid_key] = count + 1
                return (
                    (
                        fixtures.SAMPLE_MACOS_PS_TIME_START
                        if count == 0
                        else fixtures.SAMPLE_MACOS_PS_TIME_END
                    ),
                    "",
                )
            if cmd[:2] == ["ps", "-axo"] and "ppid=" in cmd[2]:
                return fixtures.SAMPLE_MACOS_PS_PROCS, ""
            if cmd[:2] == ["ps", "-axo"] and cmd[2] == "pid=":
                return "100\n200\n201\n300\n", ""
            if cmd[:2] == ["ps", "-M"]:
                return fixtures.SAMPLE_MACOS_PS_THREADS, ""
            if cmd[0] == "vmmap":
                return fixtures.SAMPLE_MACOS_VMMAP, ""
            return None, "unknown cmd"

        with mock.patch.object(probe, "_run_detail", side_effect=fake_run_detail):
            cfg = measure.MeasureConfig(
                pid=100,
                warmup=0.0,
                duration=0.05,
                interval=0.05,
                include_children=True,
                memmap=True,
            )
            rep = measure._measure_macos(100, cfg, lambda: None, probe=probe)

        self.assertEqual(rep["max_processes_observed"], 3)
        self.assertEqual(rep["memory"]["peak_rss_bytes"], (12000 + 4096 + 2048) * 1024)
        self.assertEqual(
            rep["memory"]["peak_footprint_bytes"], round(72.5 * 1024 * 1024) * 3
        )
        self.assertGreater(rep["cpu"]["total_pct"], 0.0)
        self.assertIsNone(rep["cpu"]["threads"][0]["user_pct"])
        self.assertIsNone(rep["cpu"]["threads"][0]["system_pct"])
        self.assertIsNotNone(rep["memmap"])
        human = measure.format_human_report(rep)
        self.assertNotIn("sys 0.00%", human)

    def test_macos_vmmap_sip_error_propagates_to_gate(self) -> None:
        probe = measure.MacOSProbe()

        def fake_run_detail(
            cmd: list[str], timeout: float = 10.0
        ) -> tuple[str | None, str]:
            del timeout
            if cmd[:2] == ["ps", "-p"] and cmd[-1] == "state=":
                return "S\n", ""
            if cmd[:2] == ["ps", "-p"] and cmd[-1] == "time=":
                return "0:01.00\n", ""
            if cmd[:2] == ["ps", "-axo"] and "ppid=" in cmd[2]:
                return fixtures.SAMPLE_MACOS_PS_PROCS, ""
            if cmd[:2] == ["ps", "-axo"] and cmd[2] == "pid=":
                return "100\n", ""
            if cmd[:2] == ["ps", "-M"]:
                return fixtures.SAMPLE_MACOS_PS_THREADS, ""
            if cmd[0] == "vmmap":
                return None, "vmmap cannot examine hardened binary (SIP)"
            return None, ""

        with mock.patch.object(probe, "_run_detail", side_effect=fake_run_detail):
            cfg = measure.MeasureConfig(
                pid=100,
                warmup=0.0,
                duration=0.05,
                interval=0.05,
                memmap=True,
                gates=measure.GateConfig(max_footprint_bytes=100_000_000),
            )
            rep = measure._measure_macos(100, cfg, lambda: None, probe=probe)
        self.assertIn("hardened binary", rep.get("memmap_error", ""))
        with self.assertRaisesRegex(measure.MeasurementError, "hardened binary"):
            measure.evaluate_gates(rep, cfg.gates)

    def test_gate_evaluation_pass_fail_and_unavailable(self) -> None:
        sample_report = {
            "cpu": {"total_pct": 4.2},
            "memory": {
                "peak_rss_bytes": 100_000_000,
                "peak_pss_bytes": 80_000_000,
                "peak_footprint_bytes": None,
                "rss_growth_bytes": 5_000_000,
            },
        }
        checks_pass = measure.evaluate_gates(
            sample_report,
            measure.GateConfig(
                max_rss_bytes=100_000_000,
                max_pss_bytes=90_000_000,
                max_cpu_pct=5.0,
                max_growth_bytes=5_000_000,
            ),
        )
        self.assertTrue(all(c["passed"] for c in checks_pass))

        checks_fail = measure.evaluate_gates(
            sample_report,
            measure.GateConfig(max_rss_bytes=99_999_999, max_cpu_pct=3.0),
        )
        self.assertEqual([c["passed"] for c in checks_fail], [False, False])

        with self.assertRaises(measure.MeasurementError):
            measure.evaluate_gates(
                sample_report, measure.GateConfig(max_footprint_bytes=100_000_000)
            )


class TestMeasureLiveIntegration(unittest.TestCase):
    def _run_cli(
        self, *args: str, script: Path | None = None, env: dict[str, str] | None = None
    ) -> subprocess.CompletedProcess[str]:
        target = script or (SCRIPTS_DIR / "measure.py")
        return subprocess.run(
            [sys.executable, str(target), *args],
            capture_output=True,
            text=True,
            env=env,
            check=False,
        )

    def test_allocator_gate_pass_and_fail_and_memmap(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        script = fixtures.factory_write_file(
            tmp / "alloc.py",
            "import time\n"
            "buf = bytearray(36 * 1024 * 1024)\n"
            "for i in range(0, len(buf), 4096):\n"
            "    buf[i] = 1\n"
            "time.sleep(20)\n",
        )

        # Should fail tight 20MB budget (exit 1)
        fail_proc = self._run_cli(
            "--warmup",
            "0.3",
            "--duration",
            "0.6",
            "--interval",
            "0.2",
            "--max-rss",
            "20MB",
            "--memmap",
            "--json",
            "--",
            sys.executable,
            str(script),
        )
        self.assertEqual(fail_proc.returncode, 1, fail_proc.stderr)
        data = json.loads(fail_proc.stdout)
        self.assertGreater(data["memory"]["peak_rss_bytes"], 30_000_000)
        self.assertFalse(data["gates"]["passed"])
        self.assertIsNotNone(data["memmap"])
        self.assertTrue(data["memmap"]["categories"])

        # Should pass generous 250MB budget (exit 0)
        pass_proc = self._run_cli(
            "--warmup",
            "0.2",
            "--duration",
            "0.4",
            "--interval",
            "0.2",
            "--max-rss",
            "250MB",
            "--json",
            "--",
            sys.executable,
            str(script),
        )
        self.assertEqual(pass_proc.returncode, 0, pass_proc.stderr)
        self.assertTrue(json.loads(pass_proc.stdout)["gates"]["passed"])

    def test_growth_gate_detects_leak(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        script = fixtures.factory_write_file(
            tmp / "leak.py",
            "import time\n"
            "chunks = []\n"
            "for _ in range(30):\n"
            "    b = bytearray(4 * 1024 * 1024)\n"
            "    for i in range(0, len(b), 4096):\n"
            "        b[i] = 7\n"
            "    chunks.append(b)\n"
            "    time.sleep(0.15)\n",
        )
        proc = self._run_cli(
            "--warmup",
            "0.2",
            "--duration",
            "0.9",
            "--interval",
            "0.2",
            "--max-growth",
            "4MB",
            "--json",
            "--",
            sys.executable,
            str(script),
        )
        self.assertEqual(proc.returncode, 1, proc.stderr)
        data = json.loads(proc.stdout)
        self.assertGreater(data["memory"]["rss_growth_bytes"], 4_000_000)

    def test_crash_returns_exit_2_with_log_tail(self) -> None:
        proc = self._run_cli(
            "--warmup",
            "0.5",
            "--duration",
            "0.5",
            "--",
            sys.executable,
            "-c",
            "import sys; print('boom-marker', file=sys.stderr); sys.exit(9)",
        )
        self.assertEqual(proc.returncode, 2)
        self.assertIn("boom-marker", proc.stderr)

    def test_multithread_cpu_and_include_children(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        child_script = fixtures.factory_write_file(
            tmp / "child.py",
            "import time\n"
            "buf = bytearray(24 * 1024 * 1024)\n"
            "for i in range(0, len(buf), 4096):\n"
            "    buf[i] = 3\n"
            "end = time.monotonic() + 10\n"
            "x = 0\n"
            "while time.monotonic() < end:\n"
            "    x = (x + 1) & 0xFFFF\n",
        )
        parent_script = fixtures.factory_write_file(
            tmp / "parent.py",
            "import subprocess, sys, threading, time\n"
            "def spin():\n"
            "    x = 0\n"
            "    end = time.monotonic() + 10\n"
            "    while time.monotonic() < end:\n"
            "        x = (x + 1) & 0xFFFF\n"
            "t = threading.Thread(target=spin, name='busy-worker', daemon=True)\n"
            "t.start()\n"
            f"p = subprocess.Popen([sys.executable, {str(child_script)!r}])\n"
            "time.sleep(10)\n",
        )
        proc = self._run_cli(
            "--warmup",
            "0.3",
            "--duration",
            "0.7",
            "--interval",
            "0.2",
            "--include-children",
            "--json",
            "--",
            sys.executable,
            str(parent_script),
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        self.assertGreaterEqual(data["max_processes_observed"], 2)
        self.assertGreater(data["memory"]["peak_rss_bytes"], 24_000_000)
        self.assertGreater(data["cpu"]["total_pct"], 25.0)
        self.assertTrue(data["cpu"]["threads"])

    def test_pty_mode_isatty_and_grandchild_cleanup(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        marker_pid_file = tmp / "grandchild.pid"
        tty_flag_file = tmp / "isatty.txt"
        script = fixtures.factory_write_file(
            tmp / "tui.py",
            "import os, subprocess, sys, time\n"
            f"open({str(tty_flag_file)!r}, 'w').write(str(sys.stdout.isatty()))\n"
            "gc = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
            f"open({str(marker_pid_file)!r}, 'w').write(str(gc.pid))\n"
            "for _ in range(100):\n"
            "    sys.stdout.write('\\x1b[2Jhello-tui\\n' * 10)\n"
            "    sys.stdout.flush()\n"
            "    time.sleep(0.05)\n",
        )
        proc = self._run_cli(
            "--mode",
            "pty",
            "--cols",
            "120",
            "--rows",
            "40",
            "--warmup",
            "0.3",
            "--duration",
            "0.5",
            "--interval",
            "0.2",
            "--ready-cmd",
            f"test -s {marker_pid_file}",
            "--isolate-env",
            "--json",
            "--",
            sys.executable,
            str(script),
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual(tty_flag_file.read_text(encoding="utf-8"), "True")
        grandchild_pid = int(marker_pid_file.read_text(encoding="utf-8").strip())
        # Verify process-group cleanup reaped the grandchild as well
        deadline = time.monotonic() + 2.0
        alive = True
        while time.monotonic() < deadline:
            try:
                os.kill(grandchild_pid, 0)
            except ProcessLookupError:
                alive = False
                break
            time.sleep(0.05)
        self.assertFalse(
            alive, f"grandchild pid {grandchild_pid} leaked after measure.py exit"
        )

    def test_attach_pid_does_not_kill_target(self) -> None:
        bg = fixtures.factory_background_process(
            self, [sys.executable, "-c", "import time; time.sleep(30)"]
        )
        proc = self._run_cli(
            "--pid",
            str(bg.pid),
            "--warmup",
            "0.1",
            "--duration",
            "0.4",
            "--interval",
            "0.2",
            "--json",
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        self.assertEqual(data["target"]["type"], "pid")
        self.assertEqual(data["pid"], bg.pid)
        self.assertIsNone(
            bg.poll(), "attached target must stay alive after measure.py exits"
        )

    def test_standalone_copy_runs_with_isolated_python(self) -> None:
        """Guarantees measure.py has zero sibling/local imports when copied into another repo's CI."""
        tmp = fixtures.factory_temp_dir(self, prefix="standalone-copy-")
        copied = tmp / "measure-gate.py"
        shutil.copy2(SCRIPTS_DIR / "measure.py", copied)
        clean_env = dict(os.environ)
        clean_env.pop("PYTHONPATH", None)
        proc = subprocess.run(
            [
                sys.executable,
                "-I",
                str(copied),
                "--warmup",
                "0.1",
                "--duration",
                "0.3",
                "--interval",
                "0.15",
                "--max-rss",
                "500MB",
                "--json",
                "--",
                sys.executable,
                "-c",
                "import time; time.sleep(5)",
            ],
            cwd=str(tmp),
            env=clean_env,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertTrue(json.loads(proc.stdout)["gates"]["passed"])

    def test_ready_cmd_timeout_is_enforced(self) -> None:
        t0 = time.monotonic()
        proc = self._run_cli(
            "--ready-cmd",
            "sleep 30",
            "--ready-timeout",
            "0.4",
            "--warmup",
            "0.1",
            "--duration",
            "0.2",
            "--",
            sys.executable,
            "-c",
            "import time; time.sleep(10)",
        )
        elapsed = time.monotonic() - t0
        self.assertEqual(proc.returncode, 2)
        self.assertIn("readiness check timed out", proc.stderr)
        self.assertLess(elapsed, 4.0)

    @unittest.skipUnless(
        sys.platform.startswith("linux") and shutil.which("Xvfb"),
        "Xvfb smoke test requires Linux with Xvfb installed",
    )
    def test_linux_xvfb_mode_sets_display_unsets_wayland_and_cleans_up(self) -> None:
        tmp = fixtures.factory_temp_dir(self)
        env_out = tmp / "env.json"
        script = fixtures.factory_write_file(
            tmp / "xapp.py",
            "import json, os, time\n"
            f"open({str(env_out)!r}, 'w').write(json.dumps({{'DISPLAY': os.environ.get('DISPLAY'), 'WAYLAND_DISPLAY': os.environ.get('WAYLAND_DISPLAY')}}))\n"
            "time.sleep(10)\n",
        )
        env = dict(os.environ)
        env["WAYLAND_DISPLAY"] = "wayland-fake"
        proc = self._run_cli(
            "--mode",
            "xvfb",
            "--warmup",
            "0.2",
            "--duration",
            "0.4",
            "--interval",
            "0.2",
            "--ready-cmd",
            f"test -s {env_out}",
            "--json",
            "--",
            sys.executable,
            str(script),
            env=env,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        captured_env = json.loads(env_out.read_text(encoding="utf-8"))
        display = str(captured_env["DISPLAY"])
        self.assertTrue(display.startswith(":"))
        self.assertIsNone(captured_env["WAYLAND_DISPLAY"])
        # Confirm the private Xvfb socket for that display was cleaned up after exit
        disp_num = display.lstrip(":")
        self.assertFalse(Path(f"/tmp/.X11-unix/X{disp_num}").exists())


if __name__ == "__main__":
    unittest.main()
