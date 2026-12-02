# Browser regression suite

Seven Playwright cases cover the stream. The Chromium project runs all seven, including one API-only check. Firefox repeats the live hiring flow and recovery from a failed API read. The [test source](../frontend/qa/tests/career.spec.ts) and [recorded failing trace](evidence/application-count.trace.zip) are included.

## Test plan and coverage map

The viewer joins one shared, read-only hiring simulation. The most damaging failures are a stream that appears live while its career stands still, a timeline that loses progress, and an outage that leaves the viewer stranded. These checks exercise the React build, FastAPI routes, SQLite and live WebSocket on loopback.

| Risk | Scenario | What the viewer or API caller must see | Browser |
| --- | --- | --- | --- |
| P0 | Follow a career live | Join at the first job listing and watch that employer's application and accepted offer appear without refreshing. | Chromium and Firefox |
| P0 | Reload an active application | The job, application event and progress counter still describe the same saved career. | Chromium |
| P0 | Recover from a failed initial read | A failed interview-stats request exposes the backend warning. Reloading after service recovery opens the real dashboard. | Chromium and Firefox |
| P1 | Reconnect a dropped live stream | A viewer sees the reconnecting indicator, gets back on air and receives new career events. | Chromium |
| P1 | Count submitted applications | The career dashboard counts a submitted application even before any offer exists. | Chromium |
| P1 | Show interview results | The technical accuracy panel reflects the completed answer and its category. | Chromium |
| P2 | Reject invalid history limits | The events API rejects limits outside 1–500 and still serves a valid bounded history in newest-first order. | Chromium project, API check |

Each case starts a separate synthetic career. Startup snapshots use the real engine to reach a known stage. Live checks start the normal simulator loop after the viewer connects. Only the two outage cases intercept traffic.

## Run locally

Start in the repository root with Git, Python 3.13 and Node.js 24 including Corepack. Install the backend in the root virtual environment so the runner can find it.

**Windows PowerShell**

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
cd frontend
corepack pnpm@10.34.9 install --frozen-lockfile
corepack pnpm@10.34.9 exec playwright install chromium firefox
corepack pnpm@10.34.9 test:e2e
```

**Linux** (the same install and run sequence as the pull-request job)

```bash
python3.13 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
cd frontend
corepack pnpm@10.34.9 install --frozen-lockfile
corepack pnpm@10.34.9 exec playwright install --with-deps chromium firefox
corepack pnpm@10.34.9 test:e2e
```

For a smaller run, append `--project=firefox-smoke` or `--project=chromium --grep "refresh preserves"` to the test command. Append `--repeat-each=3` to repeat the full suite against fresh databases.

### Test data and timing

The runner builds the viewer once into a temporary directory. Each case gets a new FastAPI process on an OS-assigned loopback port and a fresh SQLite file in its Playwright output directory. That process also serves the built viewer, so API calls and WebSocket frames reach the same local career. Playwright removes successful cases' temporary output and retains a failed case's database for inspection.

The fixture explicitly selects the app's `MockBrainAdapter` with seed `1643`. The first job produces a submission on tick 3, a correct technical answer on tick 7 and an accepted offer on tick 9. Tests use real hiring decisions, transactions, queries and broadcasts. A harness-only start command releases the simulator clock after the viewer is ready. The checks wait for page assertions, responses or socket frames. Setup requires neither an account nor a connectome download.

## Inspect a failure

From `frontend`, serve the latest regular run's report and select the failed assertion. Its trace includes the action timeline, DOM snapshots and network responses. Playwright also saves a screenshot and prints the path to the raw trace.

```sh
corepack pnpm@10.34.9 exec playwright show-report
corepack pnpm@10.34.9 exec playwright show-trace ../docs/evidence/application-count.trace.zip
```

The second command opens the included demo trace. Substitute a failed run's `trace.zip` to inspect that run. The [pull-request workflow](../.github/workflows/playwright.yml) uses the same two projects with zero retries. It uploads the HTML report and its trace attachments as `playwright-report` for 14 days. After extracting the artifact, pass its directory to `playwright show-report`.

## Reproduce the caught regression

The upstream history through `44c9fb4` contains the initial app and two documentation commits. This demo uses a [temporary one-line fault](../frontend/qa/demo/application-count.patch) that makes the Applications tile read the offer count. After one submission, the two values differ.

From the repository root, after completing setup, run the appropriate command.

```powershell
.\.venv\Scripts\python.exe frontend/qa/demo/run.py
```

```bash
.venv/bin/python frontend/qa/demo/run.py
```

The script applies the fault, runs the Chromium counter test, reverses the patch in a `finally` block and verifies the component matches its original bytes. It checks for the specific failed assertion and trace before running the full clean suite. Each reproduction writes separate reports under `qa-evidence/fail/report` and `qa-evidence/pass/report`. To inspect the failure report from `frontend`, run `corepack pnpm@10.34.9 exec playwright show-report ../qa-evidence/fail/report`.

**Observed locally on December 2, 2026**

| Run | Result |
| --- | --- |
| Temporary fault, Chromium counter test | One failure. The Applications tile showed `0` after one submission. |
| Restored component, full suite | All nine project checks passed with zero retries. |
| Separate repeatability run | All 27 project checks passed across three repetitions. |

In the captured trace, select the failed `toHaveText` assertion to see expected `1` and received `0`. In **Network**, open `GET /api/stats`. Its HTTP 200 response contains `applications_sent: 1` and `offers: 0`, which isolates the fault to the displayed counter. Hosted CI awaits a pull request.
