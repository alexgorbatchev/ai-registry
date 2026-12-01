"""Shared fixture factories for cpu-mem-debugging script tests.

Every created directory or spawned process registers cleanup at creation time.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import measure

SAMPLE_LINUX_SMAPS = """\
55a100000000-55a100200000 r-xp 00000000 08:01 1001 /usr/local/bin/myapp
Size:               2048 kB
Rss:                1500 kB
Pss:                1500 kB
Private_Dirty:         0 kB
55a100400000-55a101400000 rw-p 00000000 00:00 0 [heap]
Size:              16384 kB
Rss:               12000 kB
Pss:               12000 kB
Private_Dirty:     12000 kB
7f0000000000-7f0000800000 rw-p 00000000 00:00 0
Size:               8192 kB
Rss:                4000 kB
Pss:                4000 kB
Private_Dirty:      4000 kB
7f0001000000-7f0003000000 r-xp 00000000 08:01 2002 /usr/lib/x86_64-linux-gnu/libnvidia-gpucomp.so.595
Size:              32768 kB
Rss:               20000 kB
Pss:               10000 kB
Private_Dirty:         0 kB
7f0004000000-7f0006000000 r-xp 00000000 08:01 2003 /usr/lib/x86_64-linux-gnu/libLLVM.so.20.1
Size:              32768 kB
Rss:               15000 kB
Pss:                7500 kB
Private_Dirty:         0 kB
7f0007000000-7f0007200000 r-xp 00000000 08:01 2004 /usr/lib/x86_64-linux-gnu/libc.so.6
Size:               2048 kB
Rss:                1000 kB
Pss:                 100 kB
Private_Dirty:         0 kB
7fff00000000-7fff00021000 rw-p 00000000 00:00 0 [stack]
Size:                132 kB
Rss:                  64 kB
Pss:                  64 kB
Private_Dirty:        64 kB
7fff00080000-7fff00082000 r-xp 00000000 00:00 0 [vdso]
Size:                  8 kB
Rss:                   4 kB
Pss:                   1 kB
Private_Dirty:         0 kB
"""

SAMPLE_LINUX_SMAPS_COMPILER = """\
55a100000000-55a100200000 r-xp 00000000 08:01 1001 /usr/bin/clang
Size:               2048 kB
Rss:                1500 kB
Pss:                1500 kB
Private_Dirty:         0 kB
7f0004000000-7f0006000000 r-xp 00000000 08:01 2003 /usr/lib/x86_64-linux-gnu/libLLVM.so.20.1
Size:              32768 kB
Rss:               15000 kB
Pss:                7500 kB
Private_Dirty:         0 kB
"""

SAMPLE_MACOS_PS_PROCS = """\
  100     1  12000
  200   100   4096
  201   200   2048
  300     1   8192
"""

SAMPLE_MACOS_PS_THREADS_START = """\
USER   PID  %CPU %MEM      VSZ    RSS   TT  STAT STARTED      TIME COMMAND
alex   100   0.0  0.2  4000000  12000 s001  S    10:00AM   0:01.00 /usr/local/bin/myapp
alex   100   0.0  0.2  4000000  12000 s001  S    10:00AM   0:00.50 /usr/local/bin/myapp
"""

SAMPLE_MACOS_PS_THREADS_END = """\
USER   PID  %CPU %MEM      VSZ    RSS   TT  STAT STARTED      TIME COMMAND
alex   100  15.0  0.2  4000000  12000 s001  S    10:00AM   0:02.50 /usr/local/bin/myapp
alex   100   5.0  0.2  4000000  12000 s001  S    10:00AM   0:01.00 /usr/local/bin/myapp
"""

SAMPLE_MACOS_VMMAP = """\
Process:         myapp [100]
Path:            /usr/local/bin/myapp
Physical footprint:         64.0M
Physical footprint (peak):  72.5M
Idle exit:                  untracked
----
                                VIRTUAL RESIDENT    DIRTY  SWAPPED VOLATILE   NONVOL    EMPTY   REGION
REGION TYPE                        SIZE     SIZE     SIZE     SIZE     SIZE     SIZE     SIZE    COUNT (non-coalesced)
===========                     ======= ========    =====  ======= ========   ======    =====  =======
CG image                          12.0M     8.0M     8.0M       0K       0K       0K       0K       14
IOAccelerator                     32.0M    16.0M    16.0M       0K       0K       0K       0K        4
MALLOC_SMALL                      48.0M    24.0M    24.0M       0K       0K       0K       0K        6
MALLOC_TINY                        8.0M     4.0M     4.0M       0K       0K       0K       0K        5
Stack                             16.0M   512K     512K       0K       0K       0K       0K        8
__TEXT                           100.0M    20.0M       0K       0K       0K       0K       0K      200
mapped file                       32.0M     6.0M       0K       0K       0K       0K       0K       10
===========                     ======= ========    =====  ======= ========   ======    =====  =======
TOTAL                            248.0M    78.5M    52.5M       0K       0K       0K       0K      247
"""

SAMPLE_MACOS_FOOTPRINT_JSON = """\
{
  "processes": [
    {
      "pid": 100,
      "name": "myapp",
      "footprint": 67108864,
      "categories": {
        "MALLOC_SMALL": {"dirty": 25165824, "swapped": 0},
        "IOAccelerator": {"dirty": 16777216, "swapped": 0},
        "Stack": {"dirty": 524288, "swapped": 0}
      }
    }
  ]
}
"""

SAMPLE_PERF_SCRIPT = """\
myapp main 1001 100.000000:   100 cpu/cycles/P:
\t    7f0001 layout_node+0x12 (/usr/local/bin/myapp)
\t    7f0002 render_frame+0x44 (/usr/local/bin/myapp)
\t    7f0003 event_loop+0x20 (/usr/local/bin/myapp)
\t    7f0004 main+0x10 (/usr/local/bin/myapp)

myapp main 1001 100.002000:   200 cpu/cycles/P:
\t    7f0005 paint_scene+0x30 (/usr/local/bin/myapp)
\t    7f0002 render_frame+0x60 (/usr/local/bin/myapp)
\t    7f0003 event_loop+0x20 (/usr/local/bin/myapp)
\t    7f0004 main+0x10 (/usr/local/bin/myapp)

myapp main 1001 100.005000:   100 cpu/cycles/P:
\t    7f0006 __vdso_clock_gettime+0x8 ([vdso])
\t    7f0003 event_loop+0x88 (/usr/local/bin/myapp)
\t    7f0004 main+0x10 (/usr/local/bin/myapp)

myapp main 1001 100.050000:   50 cpu/cycles/P:
\t    7f0007 epoll_pwait+0x14 (/usr/lib/libc.so.6)
\t    7f0003 event_loop+0x90 (/usr/local/bin/myapp)

worker-1 1002 100.010000:   300 cpu/cycles/P:
\t    7f0010 collect_proc+0x24 (/usr/local/bin/myapp)
\t    7f0011 worker_main+0x10 (/usr/local/bin/myapp)
"""

SAMPLE_PERF_SCRIPT_AFTER = """\
myapp main 1001 200.000000:   50 cpu/cycles/P:
\t    7f0001 layout_node+0x12 (/usr/local/bin/myapp)
\t    7f0002 render_frame+0x44 (/usr/local/bin/myapp)
\t    7f0003 event_loop+0x20 (/usr/local/bin/myapp)

myapp main 1001 200.002000:   350 cpu/cycles/P:
\t    7f0005 paint_scene+0x30 (/usr/local/bin/myapp)
\t    7f0002 render_frame+0x60 (/usr/local/bin/myapp)
\t    7f0003 event_loop+0x20 (/usr/local/bin/myapp)

myapp main 1001 200.050000:   50 cpu/cycles/P:
\t    7f0007 epoll_pwait+0x14 (/usr/lib/libc.so.6)
\t    7f0003 event_loop+0x90 (/usr/local/bin/myapp)
"""

SAMPLE_MACOS_SAMPLE = """\
Sampling process 100 for 5 seconds with 1 millisecond of run time between samples
Call graph:
    2500 Thread_12345   DispatchQueue_1: com.apple.main-thread  (serial)
    + 2500 start  (in dyld) + 2360  [0x19a0e0274]
    +   2500 main  (in myapp) + 48  [0x1045a1230]
    +     2000 event_loop  (in myapp) + 120  [0x1045a1400]
    +     ! 1500 render_frame  (in myapp) + 84  [0x1045a1880]
    +     ! : 1200 layout_node  (in myapp) + 64  [0x1045a1a10]
    +     ! : 300 paint_scene  (in myapp) + 32  [0x1045a1c00]
    +     ! 500 poll_events  (in libsystem_kernel.dylib) + 8  [0x19a420008]
    +     500 idle_sleep  (in libsystem_kernel.dylib) + 12  [0x19a420100]
    1000 Thread_67890: worker-1
    + 1000 _pthread_start  (in libsystem_pthread.dylib) + 136  [0x19a450000]
    +   1000 collect_proc  (in myapp) + 96  [0x1045a2000]

Total number in stack (recursive counted multiple, when >=5):
"""


def factory_temp_dir(test: unittest.TestCase, prefix: str = "cpu-mem-test-") -> Path:
    """Create an owned scratch directory inside REGISTRY_TEST_TMPDIR (or TMPDIR) and register cleanup."""
    base = os.environ.get("REGISTRY_TEST_TMPDIR") or None
    path = Path(tempfile.mkdtemp(prefix=prefix, dir=base))
    test.addCleanup(shutil.rmtree, path, True)
    return path


def factory_write_file(path: Path, content: str, executable: bool = False) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    if executable:
        path.chmod(0o755)
    return path


def factory_background_process(
    test: unittest.TestCase, cmd: list[str], cwd: Path | None = None
) -> subprocess.Popen[bytes]:
    """Spawn a process in its own session and register guaranteed process-group cleanup."""
    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd) if cwd else None,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )

    def _cleanup() -> None:
        if proc.poll() is None:
            measure.terminate_process_group(proc.pid)
        try:
            proc.wait(timeout=2.0)
        except subprocess.TimeoutExpired:
            pass

    test.addCleanup(_cleanup)
    return proc


def factory_fake_proc_root(test: unittest.TestCase) -> Path:
    """Create a minimal synthetic /proc tree for deterministic LinuxProbe tests."""
    root = factory_temp_dir(test, prefix="fake-proc-")

    # Root pid 1000 with tricky comm name containing spaces and parentheses
    p1000 = root / "1000"
    factory_write_file(
        p1000 / "stat",
        "1000 (my (app) main) S 1 1000 1000 0 -1 4194304 0 0 0 0 120 30 10 5 20 0 2 0 100 0 3000\n",
    )
    factory_write_file(
        p1000 / "smaps_rollup",
        "0-0 ---p 0 0:0 0 [rollup]\nRss: 20480 kB\nPss: 15360 kB\nPrivate_Dirty: 10240 kB\nSwap: 0 kB\n",
    )
    factory_write_file(p1000 / "smaps", SAMPLE_LINUX_SMAPS)
    factory_write_file(
        p1000 / "task" / "1000" / "stat",
        "1000 (my (app) main) S 1 1000 1000 0 -1 4194304 0 0 0 0 100 20 0 0 20 0 2 0 100 0 3000\n",
    )
    factory_write_file(
        p1000 / "task" / "1000" / "status",
        "voluntary_ctxt_switches:\t500\nnonvoluntary_ctxt_switches:\t12\n",
    )
    factory_write_file(
        p1000 / "task" / "1001" / "stat",
        "1001 (worker pool) S 1 1000 1000 0 -1 4194304 0 0 0 0 20 10 0 0 20 0 2 0 100 0 3000\n",
    )
    factory_write_file(
        p1000 / "task" / "1001" / "status",
        "voluntary_ctxt_switches:\t250\nnonvoluntary_ctxt_switches:\t3\n",
    )

    # Child pid 1010 whose smaps_rollup is missing (forces status fallback)
    p1010 = root / "1010"
    factory_write_file(
        p1010 / "stat",
        "1010 (helper) S 1000 1000 1000 0 -1 4194304 0 0 0 0 40 5 0 0 20 0 1 0 120 0 1000\n",
    )
    factory_write_file(
        p1010 / "status", "VmRSS:\t4096 kB\nRssAnon:\t2048 kB\nVmSwap:\t0 kB\n"
    )

    # Unrelated pid 2000
    p2000 = root / "2000"
    factory_write_file(
        p2000 / "stat",
        "2000 (other) S 1 2000 2000 0 -1 4194304 0 0 0 0 1 1 0 0 20 0 1 0 100 0 500\n",
    )
    return root


def factory_git_regression_repo(
    test: unittest.TestCase, *, broken_adjacent: bool = False
) -> tuple[Path, dict[str, str]]:
    """Create a 6-commit temporary git repo with a broken commit and a RAM regression commit.

    Default layout (broken_adjacent=False):
      c1: good baseline (alloc 4 MiB)
      c2: intentionally broken build (exit 125 -> git bisect skips, non-adjacent to regression)
      c3: good minor tweak (alloc 5 MiB)
      c4: REGRESSION introduced (alloc 42 MiB)
      c5: stays regressed (alloc 44 MiB)
      c6: stays regressed (alloc 45 MiB)

    When broken_adjacent=True, c3 is broken right before c4, forcing git bisect into
    ambiguous_skips over [c3, c4].
    """
    repo = factory_temp_dir(test, prefix="git-sweep-repo-")

    def git(*args: str) -> str:
        proc = subprocess.run(
            ["git", "-C", str(repo), *args],
            capture_output=True,
            text=True,
            check=True,
        )
        return proc.stdout.strip()

    git("init", "-b", "main")
    git("config", "user.name", "Test Author")
    git("config", "user.email", "test@example.com")

    if broken_adjacent:
        specs = [
            ("c1", "baseline 4 MiB", 4, True),
            ("c2", "small tweak 5 MiB", 5, True),
            ("c3", "broken build commit", 5, False),
            ("c4", "introduce 42 MiB regression", 42, True),
            ("c5", "post regression 44 MiB", 44, True),
            ("c6", "latest 45 MiB", 45, True),
        ]
    else:
        specs = [
            ("c1", "baseline 4 MiB", 4, True),
            ("c2", "minor tweak 4 MiB", 4, True),
            ("c3", "small tweak 5 MiB", 5, True),
            ("c4", "introduce 42 MiB regression", 42, True),
            ("c5", "broken build commit", 44, False),
            ("c6", "latest 45 MiB", 45, True),
        ]
    shas: dict[str, str] = {}
    for key, msg, alloc_mb, build_ok in specs:
        app_code = (
            f"# commit {key}\n"
            "import sys, time\n"
            f"ALLOC_MB = {alloc_mb}\n"
            "buf = bytearray(ALLOC_MB * 1024 * 1024)\n"
            "for i in range(0, len(buf), 4096):\n"
            "    buf[i] = 1\n"
            "time.sleep(30)\n"
        )
        build_code = (
            "#!/usr/bin/env python3\n"
            "import shutil, sys\n"
            "from pathlib import Path\n"
            f"BUILD_OK = {build_ok!r}\n"
            "if not BUILD_OK:\n"
            "    print('intentional build failure', file=sys.stderr)\n"
            "    sys.exit(1)\n"
            "out = Path(sys.argv[1])\n"
            "out.mkdir(parents=True, exist_ok=True)\n"
            "shutil.copy2('app.py', out / 'app.py')\n"
        )
        factory_write_file(repo / "app.py", app_code)
        factory_write_file(repo / "build.py", build_code, executable=True)
        git("add", "app.py", "build.py")
        git("commit", "-m", msg)
        shas[key] = git("rev-parse", "HEAD")

    return repo, shas
