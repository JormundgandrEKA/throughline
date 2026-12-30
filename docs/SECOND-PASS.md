# Throughline 0.17 • 30 December 2026

## How to reproduce the demo

Use a clean fictional workspace. In Harbourview, choose NORTHSTAR-L → Review feasibility. The typical planner has 36 hours unplaced. For the dated version, the week beginning 31 January 2028 has 57.5 hours unplaced under the original assumptions. Open Compare dated scenarios. Try 3 participants, a 2-week delay and visit days 0, 7, 28, 56. This deliberately changes three inputs for demonstration. It is not evidence that a particular schedule change alone resolves a conflict.

The revised scenario has 12 visits, with 5 hours unplaced in the peak week beginning 24 May 2027. Use preview in review to carry that schedule forward. Check the evidence, examine the exact reply, and record a conditional proposal with rationale. A positive response with residual conflicts requires confirmation. The accepted study keeps the revised start date and visit offsets. The existing Studies view still uses a typical visit frequency for running studies.

## What the numbers mean

- **Overlap.** For k marginal proportions on one common base, the joint fraction lies between max(0, sum(p) − k + 1) and min(p). 60% and 70% therefore allow 30–60%. No assumption of independent criteria.
- **Linked data.** The model groups supported rules by person in a matching fictional list with at least eight records and at least one observed judgment per included rule. The lower count requires passes on every grouped rule. The upper count includes unresolved rows with no failure. Explicit manual counts and overrides take precedence and enter as separate margins. Remaining rules use stated or guide rates. The illustration projects one list to the wider population. Representativeness is untested.
- **Conversions.** Estimated annual population scaled to the open window times overlap, divided by the competition factor, then multiplied by consent and later screening pass. Bounds round outwards. The interval holds all these inputs fixed. It ignores sampling uncertainty, incidence, changing availability and any duplication between eligibility and later screen failures. The legacy charts use a midpoint, not a calibrated prediction. Rate learning from weekly aggregates is still exploratory.
- **Work.** Starts are evenly spaced and screens are placed a week earlier where possible. Cumulative expected screens are rounded up, including failures. Follow-up defaults to twelve months when unspecified. Visits are generated at nominal intervals or user-specified day offsets. Work uses existing role, skill, task and 30-minute slot rules. Unplaced means the greedy planner could not assign work. It does not establish a minimum staffing deficit. Existing work repeats each week with assignments recalculated and pins omitted. An absence excludes one staff member for one selected week. The original comparison has no absence. Hours include existing and proposed work. Simultaneous appointments, real closures, visit windows, rooms and equipment are not solved.
- **Limits.** At most 500 participants, 5,000 expected screens, 260 weeks, 400 inferred visits or 100 manual visit days. The app flags truncated plans and blocks positive replies on them. Dated forecasting is for pending requests. A saved answer retains its schedule snapshot.
- **Evidence.** The local reader (readers/criteria.py, Apache 2.0) comes from an earlier eligibility-reading project. Supported two-sided limits, original excerpts, edited values, missing coverage and reviewer marks are visible. The three supplied scenarios have been re-read. Previously stored JSON or SQLite data may have older reader outputs. Start in an empty workspace for the demo. No hub, reference registry or credential is needed.

## Rehearsal and path to site data

In Recruitment assumptions open Try a fictional referral cohort. Its timeline is separate from the study. 120 intake events become 100 distinct IDs. Twenty-five people have a missing B result. At week zero 30 pass both and 15 remain unresolved. Week two resolves these to 40 passes. By week six 7 of 20 who agreed have enrolled. These intentionally deterministic examples test arithmetic and cutoff logic, not realism of rates.

| Stage | Next evidence required before advancing |
|---|---|
| Current fictional workspaces | Repeat synthetic tests after any reader or planner change. Keep the build isolated. |
| More representative synthetic sites | Generate dated episodes with referral IDs, protocol versions, timestamps of observation and availability, source, units, corrections and reasons. Add rescreens, staff leave, equipment contention, missed appointments, delayed results and competing studies. Seed separate development and evaluation sites. |
| Approved aggregate comparison | Agree each denominator, reporting lag and source with a partner. Compare predictions as of a fixed date with later outcomes, using aggregate counts only in a separate assessed environment. Measure missed overloads, absolute error, overpromises, interval coverage and time spent correcting fields. |
| Potential operational deployment | Define intended use and governance with the site. Review access, encryption, backups, auditability, retention, correction history, isolation and incident handling. Validate on independently reviewed data before any operational reliance. |

The prototype does not enforce fictional content in free text and does not encrypt the SQLite workspace or its backups. No identifiers, confidential questionnaires or real records belong here. The synthetic example accepts no external files.

## Repeating checks

Run python -m pytest -q tests and node tests/model.cjs. For the browser smoke test use node tests/browser.cjs with Playwright and Chromium available. To check the packaged server set THROUGHLINE_EXE to the unpacked executable and run pytest on tests/test_runs.py. Native WebView2 interaction and second-machine recovery require separate verification.
