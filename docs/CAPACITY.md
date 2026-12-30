# Throughline 0.22 | What can this site deliver?

## Two ways to check a recruitment statement

Open Capacity on a fresh fictional Harbourview. Enter the site's stated starts over the next eight weeks across the same studies. Record a fictional source. Saving replaces the statement for that site date. Export the comparison to retain the evidence at that moment. Calendar projections recalculate from current inputs.

Planned starts use enrollment anchors over 56 days. Fully placed courses require every associated screening attempt and projected appointment to fit the dated calendar, including subsequent follow-up within the roughly 58-month horizon. Office work competes for time. A gap may reflect the chosen study allocation, enrollment targets, missing qualifications or the greedy scheduling algorithm. It is not evidence of misrepresentation. This is an institution-wide view. There is no separate ward identity or validated score of institutional reliability.

The pace benchmark uses the previous 24 full weeks with an explicit enrollment count from every currently non-closed study enrolling on that Monday. At least 12 complete weeks are required. This illustrative rule can exclude busy periods and historical closed studies. An unknown count stays unknown. No calibrated model is applied to these saved site records.

In the separate synthetic exercise, use seed 8124 after week 72 and a pledge of seven. Rebuild and reveal. Fresh Harbourview delivers seven in the withheld eight weeks. Across seven non-overlapping windows starting at week 25 it delivers 1, 7, 6, 9, 6, 6 and 7. It meets the same hypothetical pledge three times. The pledge was applied retrospectively. This exercise does not measure a site's real track record. Change the seed or remove a coordinator to stress the assumption.

## Withheld eight-week results

Mean absolute errors are counts of enrollments. Bias is forecast minus outcome. The range targets 80% coverage.

| Test | Scored | 8-week pace | 24-week pace | Model | Bias | Coverage | Mean width |
|---|---:|---:|---:|---:|---:|---:|---:|
| Later weeks, same trajectories |94/96|2.89|2.44|2.45|+0.28|78.72%|6.47|
| Fresh trajectories, familiar templates |96/96|2.93|2.30|2.28|−0.41|85.42%|6.64|
| Northgate, excluded from fitting |96/96|3.74|3.13|3.50|−1.25|73.96%|7.82|
| Paired control, all templates |70/72|3.31|2.37|2.21|−0.47|87.14%|7.10|
| Coordinator unavailable |70/72|3.14|3.40|2.21|+1.27|74.29%|4.33|

The 24-week pace remains a strong benchmark. A difference of 0.02 on familiar templates gives little reason to prefer the model. On Northgate the model undershoots and the interval misses its coverage target. Only one institution design was entirely withheld. The 96 trajectories from it are not 96 independent institutions.

After inspecting the main results, we added a separate paired stress test with the model frozen. One consent-trained coordinator with the most scheduled research hours was unavailable from week 73 onward. Mean simulated enrollment fell from 6.54 to 3.09. The screening limit reduced the model centre in 34 of 70 cases, improving absolute error from 2.70 before clipping to 2.21. No main-test centre hit the limit. The model still overpredicts when that coordinator is away. These scenarios share trajectories within pairs. Do not pool them as independent tests.

## Reproduction and boundaries

Run `node tools/evaluate22.cjs` from the source folder to regenerate the embedded model, metrics and `docs/holdout22.csv`. Run `node tests/capacity.cjs` to check prefix isolation, counterfactual history equality, zero versus missing weeks, bounds and CSV metrics. The CSV includes abstentions with blank forecasts. Cut 72 means weeks 73–80 are withheld. The y column counts all generated enrollments including unreported weeks.

- The generator varies staff availability, referrals, seasonality, competing recruitment, pauses, missing blocks, late demand changes, records delays, screening failures and withdrawals. It reuses the shared booking engine. Recruitment targets are raised to 200 per study to keep enrollment active. Timeline clocks, real commitments and amendments are not reproduced in the exercise.
- Harbourview and Millbrook supply 48 trajectories each for training at cuts 24, 32, 40 and 48. Of 384 windows, 382 meet the minimum of 12 reports in 24 weeks and three in eight. A further 48 independent histories at cut 56 set the 80% absolute-residual radius to four. Scored windows use the same reporting gate. The generator, training and evaluation share assumptions.
- The model takes the median outcome of 21 nearby historical windows. Distance uses fixed weights and training-set standard deviations across reported pace, referrals, screens, missed windows, competition, pauses, study count and available screening space. The range is the median after clipping plus or minus four, bounded by zero and screening space. This interval has no guaranteed coverage under changed conditions.
- Screening space replays the last eight reported weeks of visit tasks, reserves recurring office work and greedily fills remaining slots with screens using the forecast roster. It cannot anticipate every subsequent follow-up or incidental absence. The dated site comparison separately checks full courses. No inference about real-world costs or patient eligibility follows.
- For 0.23, freeze dated fictional statements before outcomes, track ward, protocol and study mix, distinguish zero activity from non-reporting and reconcile observed starts at close. Add more distinct institutional templates and test a new frozen model on untouched sites before considering commitment probabilities.

Fictional planning only. Do not enter confidential records.
