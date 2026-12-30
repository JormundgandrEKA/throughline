# First pass • v0.16

1. 0.16 • Today on three demo sites. Harbourview displays existing vs proposed workload. Chromium walkthrough passed. Await 5 independent first-use sessions.

2. 0.16 • SQLite profiles and keyed entity rows, decision snapshots, stale-write protection, migration, rollback and restore tested. Need full historical recalculation after rule changes and cross-PC restore.

3. 0.16 • Example questionnaire parsed, reviewed and saved with source. Need independent template holdouts and field-by-field sign-off.

4. 0.16 • Source rates, assumptions and joint fictional counts shown. Independence remains in patient projection. Need bounds, cohort denominators, overlap and missing-week tests.

5. 0.16 • Checked 41-person boundary using a stub planner and actual typical-week scenarios. Limit now 500. Dated visit windows, peak weeks and absence tests remain.

6. 0.16 • Preview, export without internal rationale, reload, frozen reply, duplicate acceptance guard and start-up handoff checked. Need changed-rule replay and independent site review.

7. 0.16 • Existing Studies screens exercised. Reconcile weekly and event sources before verification.

8. 0.16 • PyInstaller Windows build, five packaged server tests passed locally. Still need native window and second offline PC, upgrade and recovery checks.

9. No pilot conducted. Recruit design partners and agree permitted fictional or aggregate examples and measures.

## Checks

Nine pytest cases passed from source. The five original HTTP tests were also run against a fresh copy of the packaged exe in server mode. The four storage tests run directly against the Python module. The Chromium smoke test exercised all three demos, a new workspace, parsed input, review, export, reload, site switching and acceptance. It did not exercise downloads in a native WebView2 window.

## Next build

1. Separate the scenario projection from the rendering code. Replace marginal multiplication with explicit overlap bounds when records are unavailable and show missingness separately.
2. Model visits as dated activities. Reconcile a hand-built constrained schedule against the current typical week and measure false alerts.
3. Expand per-field review, persist calculation rule versions and input history for replay, then test updated builds on a second machine. No real-site pilot yet.
