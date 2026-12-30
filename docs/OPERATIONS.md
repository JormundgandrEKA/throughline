# Throughline 0.20 | Operational planning

Use only fictional material. Start a fresh Harbourview site. Open Read protocol, try the example and check the activity mappings, durations, days and windows. Confirm and apply. Reopen Protocol, choose Try example amendment and preview the impact. Export the comparison before deciding whether to apply it. Applying resets draft scenario and reply settings. Amend lets you compare two reviewed revisions later.

## What to check

The example adds ECG at week 2, narrows that window and adds spirometry at baseline and weeks 4 and 8. The default library assigns each addition 30 minutes of lead time and 30 minutes of concurrent investigator time. Four extra staff hours per course become 48 extra hours for 12 planned enrollments. This is requested work. Missing facilities can leave whole visits unplaced. Check Calendar for the specific weeks, rooms and people involved. The example age floor rises from 18 to 21 and the HbA1c ceiling falls from 10% to 9%. Neither observation is converted into a recruitment estimate.

## Operating assumptions

- Procedures has 11 starters. Add a local procedure and map it manually in Protocol. Set the role, training, facility, preparation, activity, documentation, immediate follow-up and investigator overlap. Reviewed activity minutes stay fixed. Other settings apply to both revisions on recalculation. Investigator overlap is capped by activity duration. Decision snapshots retain the planning assumptions.
- Calendar uses the saved scenario or request and allows an existing-only view. The filter changes booked blocks while conflicts stay site-wide. The weekly sketch remains a rough separate estimate. Existing appointments take priority, followed by existing office work, proposed office work and proposed appointments. The simulation uses the same reservation rules with its own evolving event order.
- Each weekday starts at 09:00. Research hours are divided over working days and rounded down to half-hour slots, up to eight hours. Office blocks use remaining time from the end of the week. Startup hours are spread across available full weeks up to the configured limit. With no full lead week, review startup separately. Administration and oversight recur. A visit must fit in order on one day or the entire reservation fails. Greedy placement can miss a feasible rearrangement.
- The planner reconstructs demand from the scenario clock and enrollment history. It does not sync appointments, handle holidays or implement a live amendment cutover. The lab's historical ML results remain specific to 0.18.

## The amendment comparison

Throughline's amendment comparison (readers/amend.py and reworded.py) comes from an earlier eligibility-reading project. The reader aligns criteria by section, exact matches, moves and similarity, then checks wording and supported numeric limits. Review the source text and verify section boundaries. Missing paired excerpts give an unavailable result. The local version leaves out that project's data hub and risk scoring.

Throughline independently matches visits by day then unique label. Verify proposed matches, especially for renamed or shifted visits. Both schedules use the same current library, target and original start date. Weekly deltas compare proposed demand and incremental unplaced hours. Accepted studies and incomplete horizons omit the prospective comparison.

## Next checks

1. Reconcile a hand-booked week against Calendar, including leave and a missing facility. Review whether office work should yield to time-critical visits.
2. Add amendment effective dates, frozen completed visits and a transition plan for already enrolled cohorts. Include one-time training, consent and document work.
3. Validate criterion matches and visit pairing on independently annotated fictional revisions. Test custom procedure migration and restoration on another computer before expanding the synthetic benchmark.
