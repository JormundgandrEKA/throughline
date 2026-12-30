# Throughline 0.18 • Simulation lab

## Reproduce the comparison

Open a fresh Harbourview workspace. Choose Explore simulation. Keep seed 18, usual demand, median loss, no extra absence and the slider at week 40. The lab creates a separate 78-week scenario using site resources and active study templates. It places the site's scenario date in week 52. The default cutoff shows 135 unique referrals, 49 enrollments and 335 follow-up visits. Select Add NORTHSTAR-L, then Run simulation. Existing studies show 6 versus 19 missed follow-up windows at this cutoff. This is a stress scenario, not a forecast about a real site. Change one setting at a time. The proposed study opens in week 13 regardless of the sponsor's dates in the separate Forecast screen.

- **Overview** shows events available through the current cutoff and participation by study. Teal is appointments, orange is missed windows. A bar opens that week's ledger.
- **Schedule** changes one study's nominal visit offsets, symmetric calendar-day tolerance, recurring procedure and staffing duration. Click Apply and replay to rerun from the beginning. Restore all visit templates clears overrides. The schedule is specific to this lab.
- **Visit ledger** filters by week, misses, study or synthetic ID. The export includes the full history through the slider cutoff regardless of the table filter, plus the scenario settings and study templates. Never enter real names or patient records.
- **Backtest** issues forecasts using only earlier data. Reveal outcomes to see absolute errors. Moving the slider hides the outcome again. Use an earlier cutoff if the simulated site has already filled its targets.

Site settings and the cutoff persist locally. The ledger is recomputed. Changes to staff, trial templates or simulator code may change future reproductions. Site logs, decisions and sponsor replies are untouched.

## What the simulator assumes

The schedule is intentionally different from a replay of the demo logs. Active studies restart at three-week intervals with fictional referral demand until target or the 78-week limit. Incoming demand varies by site, study and season. Referrals have keyed repeat events, delayed records, consent, screening, rejection, enrollment and follow-ups. A cancellation can be retried inside the window. Missed screens end that referral. A later visit can follow a missed follow-up. Dropout is applied between attended visits. A final attended visit marks completion. Unfinished courses are censored at the simulation end.

Each weekday has up to sixteen half-hour slots from 09:00. Research time is spread over declared workdays and rounded down. The greedy scheduler prioritizes earlier closing windows then follow-ups. Screening uses consent-trained staff and an exam room. Visits need a qualified nurse or coordinator and one facility for the whole slot, with an investigator attending the first half-hour. Infusions use a chair, spirometry uses the lab, other work uses an exam room. The procedure and duration defaults are illustrative, based on available resources and study inputs. Manual offsets can include up to 100 visits. Automatic templates cap at 52. Some windows have no weekday. Leave is generated per person-week with an optional additional full week. A failure reason is the last observed blocker, not a causal diagnosis.

This first scheduling model uses one recurring procedure type per study. It omits holiday calendars, separate per-procedure visit tables, administrative workload, travel, variable shifts, rescreening and simultaneous multiple resource requirements beyond the described reservations. It assumes distinct study names. Matching keyed random draws reduce noise when comparing scenarios. Changed availability can still alter later referrals and outcomes. Comparisons are differences in counts, not paired evidence of displacement.

## Evidence and limits

ClinicalTrials.gov via AACT, 31 October 2026 snapshot. Reference sources are the [ClinicalTrials.gov registry](https://clinicaltrials.gov/) and [AACT](https://aact.ctti-clinicaltrials.org/). The app redistributes no registry rows. The offline tools/flow_reference.py calculation selects completed interventional trials with actual enrollment, one reported milestone period, numeric participant counts and at least 20 starters. Summed starts must equal enrollment and completed plus not completed. Among 30,491 qualifying trials, the unweighted quartiles of the fraction not completing were 1.786%, 9.000% and 21.816%. These motivate low, middle and high settings. Noncompletion includes reasons other than withdrawal and is not a local withdrawal hazard. The simulator translates the scenario into a constant between-visit probability. Do not interpret it as fitted site behavior.

No registry-derived weekly staffing, screening or arrival histories were used. All other event rates are illustrative. A structured next evaluation would use independent simulated mechanisms, missing data and reporting delays, then compare approved historical aggregate weeks against the same simple baselines. Record definitions and the cutoff before examining outcomes.

## Regression experiment

The target is new site enrollments over the next eight weeks, capped by remaining open places. Features include eight- and sixteen-week enrollment, referrals, screens, missed windows, remaining places and recent agreements. Ridge regression uses a fixed penalty of 10, excluding the intercept. No model service or training runs in the app.

Three demo profiles, 60 training seeds 1000–1059 and 30 disjoint test seeds 9000–9029 per profile. Seven cutoffs per simulation, weeks 16 through 64 in eight-week steps. Closed enrollment portfolios are excluded. The simulated demand and loss settings vary by seed. Training used 1,046 windows, evaluation 520. Mean absolute error in enrollments follows.

| Profile | Windows | Prior 8 weeks | Prior 16 weeks scaled | Ridge |
|---|---:|---:|---:|---:|
| Harbourview | 203 | 3.10 | 3.61 | 2.45 |
| Millbrook | 148 | 1.55 | 1.44 | 1.13 |
| Northgate | 169 | 2.66 | 2.69 | 1.77 |
| Overall | 520 | 2.52 | 2.69 | 1.85 |

The score is per window. Windows from one run are dependent. The test shares the generator and site templates with training. This tests transport across seeds, not new sites or real operations. Custom scenarios can differ from training. The model does not set recruitment commitments.

## Developer checks

Run node tools/train.cjs to regenerate benchmark.js from the three fictional source profiles. It uses no local workspace. Run node tests/sim.cjs, node tests/model.cjs, python -m pytest -q tests and node tests/browser.cjs. Browser checks require Playwright and Chromium. The flow reference script alone needs pandas, PyArrow and the separate collaborator registry directory. No such dependencies are needed for end users.
