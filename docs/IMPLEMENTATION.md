# Throughline 0.21 | Ongoing study amendments

## A five-minute review

Open a fresh fictional Harbourview and choose Implement → LUMEN-2. The default exercise adds an ECG to each remaining visit. Alternatively, open Import a replacement schedule, review the complete matrix and select Use in implementation plan. Replacing a long treatment course with a short example can remove much of the original workload. Inspect Protocol differences before interpreting any reduction.

1. Leave the proposed effective date 21 days ahead. Check who needs training. The coordinator and investigator are preselected where available. Change their time or disable training by setting minutes to zero.
2. Check the re-consent assumption. Enter the duration of the activity alone. The site Consent recipe supplies other work and investigator overlap. Zero omits this activity.
3. Leave the price fields blank. Preview all six remaining enrollments and inspect conflicts. Change Additional enrollments to two and preview again. This changes the modeled study total to four. The original target stays eight.
4. Review the roster and appointments. Export the comparison. Saving adds the scenario to the operational calendar and dated forecasts. Open the implementation calendar to see the effective week. Use the previous weeks to check training.
5. Withdraw the simulation to restore the original projection. One transition per study can be active. Withdrawn plans remain in the study record. Saved reports reflect the inputs at review. Recalculated calendars can change with staffing, site settings and scenario date.

## What the numbers mean

The original and revised demand use the same selected enrollment level. Additional appointments are scheduled at evenly spaced enrollment dates up to close, using the site's screening assumption. The comparison samples zero, one, half the remaining target rounded down, the selected count and the full remainder. A sample passes the scheduling check if all its new appointments fit and total site unplaced hours do not exceed the revised zero-addition case. Existing work can still move. Greedy booking, nonlinear visit timing and incomplete reporting make this a scenario test. A passing sample does not establish the site's most probable recruitment, a maximum or a safe commitment.

Recent pace uses the last 91 calendar days or the shorter time since opening. The prototype withholds extrapolation with fewer than six logged weeks. Six is an illustrative display rule with no validation. LUMEN-2 has only two logged weeks in that interval. A missing week might mean no activity or a missing report. Test explicitly recorded zeroes, closed weeks, competing studies, referral volume and missing reporting before calibrating probabilities on held-out periods and sites.

In an unchanged Harbourview example at the full six additional enrollments, the default amendment adds 151 staff hours. Five modeled sessions use 10 hours including supporting work, two trainees use two hours and the remaining change is 139 hours. Some future enrollees are projected to enroll or screen before the effective date. The figures describe requested work, including failed placements.

## Boundaries

- The clock and weekly logs are fictional. Weekly enrollment dates stand in for individual anchors. Logs and recorded decisions remain intact. There is no participant-level ledger of completions, withdrawals, consent decisions or actual bookings. Elapsed work is inferred. Appointment changes compare two projections.
- Nominal dates before the effective date keep the prior schedule and cannot be booked across that boundary. Later visits use the replacement. A previously elapsed uniquely labelled visit is suppressed if moved forward under the same label. Verify renamed visits, duplicate labels, interrupted courses and visits moved backward across the boundary manually.
- Without a reviewed baseline the planner uses the existing site template. Retraining uses individual half-hour blocks in the preceding 14 days, before ordinary reservations. It conveys no certification. Unplaced training is reported and does not itself block work. Re-consent for continuing or previously screened cohorts requires a separate day on or after the effective date before the first revised appointment. Failed placement blocks subsequent appointments. These are scenario assumptions, never clinical instructions.
- The detailed comparison uses about 58 months from the scenario date. Other dated views use their own horizons. The synthetic lab and weekly sketch remain distinct baseline tools. Applying a schedule has no effect on the recruitment funnel or eligibility.
- Price is optional. The only money calculation multiplies the net change in requested study staff hours by both user-supplied blended hourly rates, sorts the endpoints and rounds to whole currency units. Enter the currency and provenance. This is sensitivity to assumptions. It excludes downstream site contracting, recruitment shortfalls, delay, vendor charges, non-labour costs and hiring. Released time need not create a cash saving.
- Published aggregate amendment-cost research was reviewed only as preliminary background. No aggregate figure was imported as a site rate. The comparison reader still supports prospective review under Amend. Implement handles operational scheduling only.

Fictional material only. No confidential information, external messages, personnel changes or real bookings.
