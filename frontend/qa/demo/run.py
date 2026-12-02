"""Reproduce a temporary UI regression, restore the component and run the suite."""

from pathlib import Path
import os
import subprocess


DEMO = Path(__file__).resolve().parent
FRONTEND = DEMO.parents[1]
ROOT = FRONTEND.parent
EVIDENCE = ROOT / "qa-evidence"
PATCH = DEMO / "application-count.patch"
TARGET = ROOT / "frontend/src/components/StatsGrid.tsx"


def playwright(phase, *args):
    folder = EVIDENCE / phase
    return subprocess.run(
        [
            "node", str(FRONTEND / "node_modules/@playwright/test/cli.js"), "test",
            "--output", str(folder / "results"), *args,
        ],
        cwd=FRONTEND,
        env={**os.environ, "PLAYWRIGHT_HTML_OUTPUT_DIR": str(folder / "report")},
    ).returncode


def main():
    # Apply and reverse only this hunk. A conflicting edit fails the apply.
    original = TARGET.read_bytes()
    subprocess.run(["git", "apply", str(PATCH)], cwd=ROOT, check=True)
    try:
        print("Temporary fault applied: APPLICATIONS now displays the offer count.", flush=True)
        status = playwright("fail", "--project=chromium", "--grep", "career stats count")
    finally:
        subprocess.run(["git", "apply", "--reverse", str(PATCH)], cwd=ROOT, check=True)
    if TARGET.read_bytes() != original:
        raise RuntimeError("The component differs from its pre-demo contents.")
    print("Original component restored.", flush=True)

    results = EVIDENCE / "fail/results"
    traces = list(results.glob("*/trace.zip"))
    contexts = list(results.glob("*/error-context.md"))
    if status != 1 or len(traces) != 1 or len(contexts) != 1:
        raise RuntimeError("Expected one failed Chromium test with a trace and an assertion.")
    error = contexts[0].read_text(encoding="utf-8").split("Call log:", 1)[0]
    expected = ("One submitted application must be counted", 'Expected: "1"', 'Received: "0"')
    if not all(fragment in error for fragment in expected):
        raise RuntimeError(f"The run failed for a different reason. Inspect {contexts[0]}")
    print(f"Captured the incorrect application count in {traces[0]}", flush=True)
    if playwright("pass") != 0:
        raise RuntimeError("The clean suite failed. Inspect qa-evidence/pass/report.")
    print(f"Both HTML reports are under {EVIDENCE}")


if __name__ == "__main__":
    main()
