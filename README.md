# Throughline 0.22 • Institutional recruitment capacity

Extract the whole package to a new writable folder. Leave _internal beside Throughline.exe. Use fictional data only. Nothing else needs installing.

Start with Harbourview → Capacity. Compare a fictional eight-week pledge to the site calendar. Try synthetic seed 8124 and pledge seven, then reveal the withheld outcome. See CAPACITY.md and holdout22.csv.

Try Harbourview → Implement → LUMEN-2. Preview the default ECG exercise, then test two additional enrollments. See IMPLEMENTATION.md for assumptions.

Open Harbourview → Read protocol → Try example protocol. Confirm the fictional matrix, apply it and inspect the dated appointments. Simulation Lab uses the same reviewed visit definitions. Return to Protocol and preview the example amendment. Open Procedures to adjust the assumptions and Calendar to inspect bookings. See OPERATIONS.md and PROTOCOL.md for assumptions and limitations. SIMULATION.md describes the earlier 0.18 simulation baseline.

## Data and limitations

Use fictional data only. No live eligibility or enrollment decisions. All generated patients, sites and assumptions are illustrative. Recruitment bounds are conditional on fixed assumptions. Dated forecasts reconstruct nominal existing visits and reserve them before proposed work. The planner tests at most 500 participants. Manual proposals may exceed tested capacity and are conditional. The site date is a scenario clock.

The local workspace/throughline.sqlite3 stores site profiles, staff, requests, trials and snapshots of decisions. It is not encrypted by the application. Do not enter confidential text or patient information. No external candidate import in this edition. Use one window. If a save conflict occurs, preserve unsaved wording separately and reopen the latest version.

Back up creates a verified SQLite copy in workspace. Copy that file to a separate safe location. To restore, close Throughline, preserve the current workspace, create an empty workspace and put the chosen backup there named throughline.sqlite3. Relaunch and check the site and totals. Legacy site JSON copies placed in workspace are imported once and remain on disk. Never move an original workspace into this prototype. Reset or deletion clears the selected site's current data and history in the active database. Independent backups and original JSON files remain.

## Run it

**Portable (Windows):** unzip `Throughline-<version>-windows.zip` anywhere and run `Throughline.exe`. Nothing is installed. It opens in its own window, using the Edge WebView2 runtime that Windows 10 and 11 usually have. Without WebView2 it opens in your default browser instead.

**From source (any system with Python 3.10 or later):**

```
python run.py --browser          # opens in your browser; needs nothing but Python
pip install -r requirements.txt  # optional: pywebview, for its own window
python run.py                    # in its own window (falls back to the browser)
```

## Build the portable zip (Windows)

```
pip install -r requirements-build.txt
powershell -ExecutionPolicy Bypass -File build/build.ps1     # builds build/dist/Throughline
powershell -ExecutionPolicy Bypass -File build/package.ps1   # zips it as build/dist/Throughline-<version>-windows.zip
```

## Tests

`python -m pytest -q tests` runs server and database tests: it starts, the page loads, every site loads, save and reset work, and a pasted request is read. To test a build, set `THROUGHLINE_EXE` to the built `Throughline.exe` first.

## Layout

- `throughline/`: the program. It uses the Python standard library, plus pywebview for the window.
  - `static/`: the one-page app (vanilla JS, hand-built SVG).
  - `scenarios/`: the fictional demo sites.
  - `readers/`: reads pasted requests and eligibility criteria.
- `tools/make_scenarios.py`: writes the demo sites.
- `docs/`: design notes and version history.

## Licence

Apache License 2.0; see `LICENSE`.
