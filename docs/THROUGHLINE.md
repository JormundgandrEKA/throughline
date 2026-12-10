# Throughline

A small desktop program for a research site's director or manager: **can we take this trial, and will we enroll it on time?** A basic CTMS cut down to site capacity and enrollment feasibility. Started 10 Dec 2026; earlier eligibility work comes in as built-in rules of thumb and the criteria reader.

## The user and the day it serves
Dana runs a research site: a few coordinators, one or two investigators, a nurse, a regulatory person, six-odd trials at different stages, and a patient base the site knows roughly by condition. Every few weeks a sponsor or CRO sends a feasibility questionnaire: here is the trial, its criteria, visit schedule and our enrollment ask; how many can you enroll, and by when? Dana answers from memory, a spreadsheet and the coordinators' guesses. Meanwhile the trials already running drift behind their promised curves and nobody sees it until the sponsor calls.

Throughline holds the three things Dana needs on one screen each:
1. **Capacity**: each person's research hours, what the current trials take from them, and the headroom left.
2. **Feasibility**: a new trial's criteria as a funnel over the site's own patients, its staff load added to the capacity board, and a realistic number to promise, with a go / go-lower / decline call and its reasons.
3. **Enrollment**: every enrolling trial's screened / failed / enrolled against the promise, behind-curve warnings and a projected finish; log a week's numbers in a few seconds.

An **Overview** ties them together, and a **scenario switcher** loads ready-made fictional sites to play with.

## Scenarios (fictional, built from common site shapes)
- **Harbourview Cancer Research Unit**: an academic oncology unit near full capacity; a strict lung-cancer immunotherapy trial is asking for 12 patients.
- **Millbrook Family Medicine Research**: a small community practice with one and a half coordinators; a large obesity trial would fit its patients but not its staff.
- **Northgate Lung & Sleep Center**: a mid-size respiratory site; one COPD trial is falling behind while a severe-asthma request arrives.

## Rules of thumb
Criterion pass rates by kind, contact, consent and screen-failure shares, and hours per visit are editable defaults (`throughline/static/guide.js`). They are rough and illustrative, to be replaced by measured figures where those earn their place.

## Way of working
Build rough and whole; refine by use. Now and then a test battery limited to function (it starts, pages and APIs answer), on a named whitelist (`tests/`). Few checks against expected values.

## Layout
- `throughline/`: the program (Python standard library + pywebview for the window), `static/` the one-page app, `scenarios/` the fictional sites.
- `tools/make_scenarios.py`: writes the scenarios.
- `build/build.ps1`: builds `build/dist/Throughline`.
- `build/package.ps1`: zips the build as the portable package `build/dist/Throughline-<version>-windows.zip` (README and LICENSE inside); `README.md` is the front page for sharing.
- Workspace (your edits): `workspace/` beside the program; a scenario can be reset to its start.

## The road (10 Dec 2026)
The program is one road the director travels, each step following from the last: Your site today → A request arrives → Who could join → Who does the work → What to promise → Keeping promises. Visuals first (hover for values, click to change), unusual but easy to read: staff as glasses filling with trial hours, patients as a Sankey flow with a drop-out box at each criterion, 1,000 dots for "of every 1,000 patients", a gauge for the promise, trials as lanes on a road. Every finding is said twice: in plain words, and in trial terms.

Since 0.13 the stops are named Site Summary, Requests, Recruitment Pool, Work & Scheduling, Enrollment Analysis, and Logging & Follow-Up. Staff load everywhere comes from the Work & Scheduling planner, shown as thermometer bars rather than glasses.
