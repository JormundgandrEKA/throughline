# Throughline

A small desktop program for a clinical research site's director or manager. It answers two questions: **can we take this trial, and will we enroll it on time?**

Throughline walks one road of six stops:

1. **Site Summary**: the team's research hours as thermometer bars, flags that need attention, and the site's patients by condition.
2. **Requests**: a sponsor's feasibility request. Enter it, paste a questionnaire for Throughline to read, or pick a simulated one.
3. **Recruitment Pool**: the trial's rules held against a candidate list and against every patient the site will see while enrollment is open.
4. **Work & Scheduling**: a typical week in 30-minute slots, with each task placed on someone trained for it, and pointers on gaps and load.
5. **Enrollment Analysis**: one number to promise, a timeline, what would change it, a confidence label and draft questionnaire answers.
6. **Logging & Follow-Up**: each trial against its promise, the weekly log, candidate follow-through, and the site's own rates.

Every finding is said twice: in plain words, and in trial terms.

> **Everything in Throughline is fictional.** The demo sites, people, patients, trials and sponsors are invented. The rates and times it starts from are rules of thumb for demonstration ("About the numbers" in the app lists them). It is a prototype, not validated software. Do not use it to make real enrollment commitments.

## Privacy

Throughline runs on your computer only. Its server listens on 127.0.0.1, nothing is sent anywhere, and your sites and edits are kept in a `workspace` folder beside the program. If you import a real candidate list, it stays in that folder. Do not share the folder.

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

`python -m pytest -q tests` runs a small function battery: it starts, the page loads, every site loads, save and reset work, and a pasted request is read. To test a build, set `THROUGHLINE_EXE` to the built `Throughline.exe` first.

## Layout

- `throughline/`: the program. It uses the Python standard library, plus pywebview for the window.
  - `static/`: the one-page app (vanilla JS, hand-built SVG).
  - `scenarios/`: the fictional demo sites.
  - `readers/`: reads pasted requests and eligibility criteria.
- `tools/make_scenarios.py`: writes the demo sites.
- `docs/`: design notes and version history.

## Licence

Apache License 2.0; see `LICENSE`.
