# Throughline 0.19 • Protocol to appointments

## Try the entire workflow

1. Extract the zip into a new writable folder. Keep the earlier build and workspace separate. Launch Throughline.exe. Choose Harbourview → Read protocol → Try example protocol.
2. The fictional CALDER-3 table is a teaching fixture, not the NORTHSTAR-L protocol. Applying it to this demo request is an intentional hypothetical. In the table, compare the original marks with the editable day offsets, early and late tolerances, staff qualifications and durations. Look at the eligibility excerpt separately. Its two entries do not overwrite the sponsor request.
3. Confirm the mapping and select Apply reviewed schedule. The request now uses a screening visit seven days before enrollment plus visits on days 0, 14, 28 and 56. The default four follow-ups for 12 people create 48 planned follow-ups. The table includes 12 procedure occurrences per complete course including screening. Separate screening attempts can add work.
4. Forecast opens on the peak week. Click a week, then open Proposed appointments and existing conflicts. A placed visit shows actual date, procedure starts, staff and facility. A missed visit shows the unmet requirement and its window. Compare three participants, keeping the timing unchanged. Use preview in review carries that alternative forward.
5. Open Simulation lab. The reviewed request is preselected after application. Inspect Schedule and Visit ledger. The lab replays fictional demand and cancellations. Forecast instead reserves existing appointments first and stress-tests a fixed enrollment target. Their totals need not match.
6. Return to Protocol → Edit saved table. Change Week 4 late from 3 to 4 and add a note. Review and apply. Reopen Protocol to see both revisions. A new revision resets the current scenario, reply draft and evidence ticks. Saved revisions belong to this request. A recorded reply must be reopened before editing. An accepted study retains its reviewed schedule.

## Reading a source

Use synthetic material only. The program runs locally. The site workspace and exported files are not encrypted. A previously pasted request can already contain its entire source text. The Protocol workflow stores a reviewed table, mappings, notes and revision metadata. The simulation export may include those inputs.

- Best inputs are a simple Word table (.docx), tab-separated spreadsheet cells or CSV. Markdown with a pipe-delimited matrix is supported. Standard text formats use UTF-8.
- The first column labels procedures. Use one column per visit, such as Screening, Baseline, Day 14 or Week 4. A separate Day row can supply offsets. Baseline is 0 and Week 1 is 7. Day 1 is literally +1. Change it if the protocol numbers enrollment as Day 1. One optional negative screening column is supported. If absent, a separate standard consent screen is assumed.
- A Window row accepts 0, ±2, +/-2 or -2/+3. Missing window rows default to exact dates. Confirm the protocol's convention. An unrecognized date or tolerance needs manual correction. Conditional marks and footnotes must be resolved. X, yes, 1, check marks and a filled circle count as required. Blank, dash, no, 0 and n/a count as absent. Unmapped activities require an explicit mapping or omission and a reason. Review truncated, repeated or merged tables outside the app and supply a consolidated matrix.
- Selectable-text PDFs use pypdf layout extraction. Only reliable, aligned tables should be applied. PDFs can discard empty columns or split rows. No OCR, cross-page stitching, inference of recurring cycles, automatic footnote logic or medical interpretation. Only one table applies per revision. Multiple tables do not merge. Use a clean spreadsheet copy if necessary. Files are limited to 8 MB, 150 PDF pages and 60 visit columns. Keep tables under 150 rows.
- Eligibility preview uses the local rule reader on criteria before the table, when recognizable headings exist. The matrix parser is new Throughline code. Procedure mapping and time allowances are operational assumptions, not facts extracted from clinical evidence.

## Scheduling model

Forecast and Simulation lab use the same Lab.visit, Lab.bounds and Lab.calendar routines. Every procedure needs a qualified coordinator or research nurse, a facility for its full duration and an investigator for the first half hour. Procedures are consecutive in source row order. Staff can change between procedures. The engine reserves the full visit or nothing. A failed search never leaves partial bookings. It tries eligible weekdays using half-hour slots beginning at 09:00. Infusions use an infusion chair for at least two hours, spirometry uses the lab, and other activities use an exam room. Greedy placement can miss feasible alternatives. A reported reason is a failed placement condition, not proof of a uniquely binding resource.

Forecast reconstructs nominal cohorts from logged enrollment weeks and spreads remaining targets evenly to close. A logged week is an approximate enrollment day. It does not reconstruct individual withdrawals. It schedules existing work first. Proposed screens include estimated failures. It retains downstream demand after an unplaced visit to expose potential workload. Unplaced hours include lead staff and investigator time, charged to the nominal week. Capacity remains a separate typical-week sketch for administrative, startup and staffing work. The booking calendar does not reserve those administrative hours. Its appointment results cannot by themselves support an operational commitment. The enrollment analysis samples dated cohort sizes. A tested count is not a proven maximum. Missing setup, training and referral evidence still matter.

The lab uses the existing synthetic arrival, dropout and leave scenarios. For reviewed protocols the actual successful screening date anchors the enrollment reference via the screening offset. The lab retains its synthetic enrollment event on the screening day. Its simulated clock, priorities and booking attempts differ from the deterministic forecast. The 0.18 model benchmark is historical. No model was retrained or evaluated on new site types for this build.

## Reproduce the checks

From source run python -m pytest -q tests and node tests/model.cjs, node tests/sim.cjs, node tests/schedule.cjs and node tests/browser.cjs. The browser harness uses Playwright with Chromium. requirements.txt includes the PDF reader for source runs. Third-party notices accompany the Windows package.

Still needed before operational use: independent extraction checks across protocol layouts, measured task durations, integrated administrative reservations, validated real site data handling and a second-machine native desktop trial.
