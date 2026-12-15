# Nandurbar demonstration scenario (public-count based, assumption-driven)

**Demonstration data only. These are modelled tasks, not PoshanSetu alerts, and the outputs are not Nandurbar's actual performance.** Public counts were copied from `PoshanSetu_Free_Public_District_Data_Guide.docx` and **not independently re-verified** (the build environment could not open the source sites). Every public value, with unit, source, report month and reference date, is in `data/public/nandurbar_public_observations.csv`.

## Public observations used (June 2024 MPR unless stated)
13 ICDS projects, 95 sectors, 2,563 AWCs; 2,499 AWWs and 64 supervisors in position (of 95 sectors); 147,802 children weighed; 36,418 MUW and 11,555 SUW; health facilities at 31 Mar 2024: 293 sub-centres, 61 rural + 3 urban PHCs, 12 rural CHCs, 2 SDHs, 1 DH.

## What is derived from them
About 27.0 AWCs per sector; AWW in position 97.5% of centres; supervisor in position for 67.4% of sectors (so about one in three sectors has none); 4.5 SUW and 14.2 MUW children per AWC in the month; 32.5% of weighed children were MUW or SUW; 3.1 sub-centres and 0.8 PHC/CHC per sector.

## What is modelled
One 3-sector cluster (81 AWCs, 2 vacant AWW posts, 2 supervisors, 9 ANMs (assumed 1 per sub-centre), 2 referral desks). Follow-up tasks = children in each category x an assumed visits-per-month rate (below); SUW tasks are the high-priority share. 30 days, 20 paired seeds, SimPy.

| Assumption (NOT observed) | Low load | Base | High load |
|---|---|---|---|
| followup_visits_per_SUW_child_per_month | 1.0 | 2.0 | 4.0 |
| followup_visits_per_MUW_child_per_month | 0.25 | 0.5 | 1.0 |
| aww_availability_fraction_of_shift | 0.4 | 0.25 | 0.15 |
| travel_minutes_one_way_estimate | 20.0 | 35.0 | 60.0 |
| visit_minutes | 30.0 | 40.0 | 50.0 |
| referral_probability | 0.15 | 0.25 | 0.35 |
| facility_referral_slots_per_day_cluster | 12.0 | 12.0 | 12.0 |
| supervisor_acknowledgement_minutes | 10.0 | 15.0 | 20.0 |

Also assumed and not public: 1 ANM per sub-centre, 12 referral slots per day for the cluster, 72 h SLA, no ASHA in the baseline, 1.5x travel for neighbour cover. Travel time is an assumption, **not** an OSM/OSRM route estimate (not computed here).

## Results (median over 20 seeds; ranges show min–max over seeds)

### Base assumptions
| Scenario | First visit h | SLA % (min–max) | Backlog | AWW util % | Supervisor util % | Referral wait h | Travel h |
|---|---|---|---|---|---|---|---|
| baseline_public_staffing | 57.5 | 47.6 (42.9–50.5) | 236 | 40.7 | 80.1 | 0.6 | 682 |
| fill_supervisor_vacancies | 57.5 | 48.6 (43.0–52.4) | 236 | 40.7 | 53.9 | 0.6 | 682 |
| fill_AWW_vacancies | 57.6 | 48.5 (43.4–51.7) | 213 | 40.7 | 81.9 | 0.7 | 696 |
| neighbour_cover_for_vacant_AWCs | 58.4 | 47.2 (42.6–51.0) | 224 | 41.5 | 81.3 | 0.6 | 700 |
| add_ASHA_support_every_centre | 27.4 | 76.5 (71.2–80.1) | 92 | 22.5 | 90.1 | 1.3 | 767 |
| priority_only | 54.6 | 50.1 (44.9–51.9) | 237 | 40.7 | 80.2 | 0.5 | 683 |
| route_allocation_only | 54.1 | 50.3 (45.7–53.2) | 222 | 36.4 | 81.2 | 0.7 | 518 |

### Low load assumptions
| Scenario | First visit h | SLA % (min–max) | Backlog | AWW util % | Supervisor util % | Referral wait h | Travel h |
|---|---|---|---|---|---|---|---|
| baseline_public_staffing | 28.3 | 77.3 (75.5–82.3) | 62 | 9.9 | 31.6 | 0.0 | 227 |
| fill_supervisor_vacancies | 28.3 | 77.3 (75.5–82.5) | 62 | 9.9 | 21.1 | 0.0 | 227 |
| fill_AWW_vacancies | 28.3 | 79.4 (77.5–85.3) | 44 | 9.9 | 32.4 | 0.0 | 232 |
| neighbour_cover_for_vacant_AWCs | 28.0 | 79.3 (77.4–85.3) | 45 | 10.2 | 32.3 | 0.0 | 234 |
| add_ASHA_support_every_centre | 13.3 | 95.3 (93.1–96.3) | 22 | 5.2 | 33.2 | 0.0 | 240 |
| priority_only | 28.0 | 77.2 (75.5–82.3) | 62 | 9.9 | 31.6 | 0.0 | 227 |
| route_allocation_only | 28.1 | 77.3 (75.5–82.6) | 62 | 8.9 | 31.6 | 0.0 | 170 |

### High load assumptions (stress test, not a forecast)
| Scenario | First visit h | SLA % (min–max) | Backlog | AWW util % | Supervisor util % | Referral wait h | Travel h |
|---|---|---|---|---|---|---|---|
| baseline_public_staffing | 207.4 | 6.6 (4.9–7.9) | 1744 | 85.6 | 88.5 | 19.2 | 1008 |
| fill_supervisor_vacancies | 207.4 | 7.0 (5.1–8.5) | 1714 | 85.6 | 60.7 | 19.2 | 1008 |
| fill_AWW_vacancies | 208.0 | 6.8 (4.9–7.7) | 1732 | 85.7 | 90.2 | 20.8 | 1032 |
| neighbour_cover_for_vacant_AWCs | 208.1 | 6.5 (4.9–7.9) | 1746 | 85.6 | 88.5 | 19.1 | 1013 |
| add_ASHA_support_every_centre | 112.0 | 7.1 (6.3–8.9) | 1658 | 77.0 | 97.4 | 118.1 | 1810 |
| priority_only | 135.5 | 10.3 (8.2–11.6) | 1748 | 85.4 | 89.0 | 2.0 | 1006 |
| route_allocation_only | 190.6 | 7.2 (5.6–8.8) | 1710 | 81.7 | 92.3 | 23.8 | 836 |

## Reading the results
- The outcome is driven by two assumed numbers the public data cannot supply: how many follow-up visits each underweight child needs per month and how many days a month an AWW can spare for them. Treat the three load levels as a sensitivity range, not as predictions.
- Under base assumptions the AWW follow-up capacity is the constraint; an extra worker per centre (ASHA support) changes the picture far more than the supervisor, AWW-vacancy or priority scenarios. Filling supervisor posts lowers supervisor utilisation but barely changes SLA because tasks wait mainly for the AWW visit.
- High-load results (SLA below 10%) mean the assumed demand far exceeds the assumed capacity; they show where the system breaks under those assumptions, not what happens in Nandurbar.
- Not modelled: real distances and locations, actual referral timelines, centre-level differences, AWW duties other than follow-up beyond the availability share.

## Next to make it real
Replace assumptions with an anonymised field time study (visit duration, availability), centre coordinates plus OSM/OSRM routes for travel, and PoshanSetu alert logs once they exist. Keep public observations and assumptions in separate files, as the guide requires.
