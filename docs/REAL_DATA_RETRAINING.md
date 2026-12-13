# Real data retraining — status on 2026-12-12

**Incomplete data acquisition; no new real-data fit performed.** The supplied ZIP contains synthetic observations, WHO references, external evaluation outputs and models, but not raw external cohort inputs or authorised Indian individual records. Network requests in this runtime failed DNS resolution; the separate download service also failed to retrieve the public binary files. Do not describe the supplied model as newly trained or Indian-validated.

## Dataset access
- Poshan Tracker: https://wcd.gov.in/offerings/poshan-tracker ; public aggregate research data https://github.com/lindsayjaacks/Poshan-Tracker . Request approved pseudonymous repeated measurements directly from the data owner; aggregate counts cannot supply the target.
- MAL-ED: https://clinepidb.org/ce/app/record/dataset/DS_5c41b87221 ; https://gatesopenresearch.org/articles/4-71/v2 confirms data-provider download approval. Vellore subset is the priority. A BYU-I educational subset is documented at https://byuidatascience.github.io/data4-pins/posts/childhealth/maled_child.html (48,632 rows, country, age in days, child ID and weight), but specifically states access is for BYUI users. Do not circumvent it. Its Indian coverage and eligible rows were not verified.
- HBGDki: https://www.frontiersin.org/journals/public-health/articles/10.3389/fpubh.2024.1474222/full ; data availability section directs requests to https://www.kiglobalhealth.org/publications/introduction-to-hbgdki/ . Four Indian cohorts; approval and exact measurement cadence must be checked.
- WHO: https://www.who.int/tools/child-growth-standards/standards/weight-for-age and https://www.who.int/tools/child-growth-standards/standards/weight-velocity . Four Excel references already supplied, not freshly downloaded; not observed individual training outcomes.
- NFHS: https://www.nfhsiips.in/nfhsuser/datarequest.php ; population context, not a monthly longitudinal panel.
- CONTENT: https://functionaldataanalysis.org/dataset_content.html ; public de-identified Peru data; direct file https://ciprianstats.org/sites/default/files/covid19/content.RData .
- SMOCC: https://byuidatascience.github.io/data4-pins/posts/childhealth/dutch_child.html ; public 2,000-row teaching subset, Netherlands; direct file https://posit.byui.edu/content/1091db55-3d31-4071-b60e-a2253aa63298/childhealth_dutch.parquet .

## Run on a network-enabled computer

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-real.txt
python retrain_real.py --source content --download --output private_outputs/content_new
python retrain_real.py --source smocc --download --output private_outputs/smocc_new
```
If the download URLs fail, use the corresponding source page to obtain the files manually, then replace `--download` with `--input /path/to/file`. Do not overwrite earlier evaluation directories. These are external experiments, not validation for India.

For an approved MAL-ED export with the documented `country`, `subjid`, `agedays`, `wtkg` columns:

```bash
python retrain_real.py --source maled-india --input private_data/maled.parquet --permission-confirmed --source-note 'Approved export, version and approval reference' --output private_outputs/maled_india
```
For an approved Poshan Tracker or HBGDki export, map the data owner's data dictionary to the canonical CSV schema (see DATA_ACCESS.md). Do not invent ages, timestamps, weights or centres. Use stable pseudonymous IDs and exclude direct identifiers.

```bash
python retrain_real.py --source approved --input private_data/approved.csv --permission-confirmed --source-note 'Approved export, version and approval reference' --output private_outputs/india
```
The permission flag is a user attestation, not verification of legal permission. Run on approved storage only. Never upload raw data or individual predictions to a public repo. The script records SHA-256, source, eligible rows/children, fixed split, quality flags, baseline and RF metrics, selected model and candidate artifact. It fails if the source is unavailable or too few children are eligible; no synthetic fallback. Age-relative dates in research cohorts are not actual calendar visit dates. The 20-child minimum is a technical check, not sufficient evidence for deployment. The script has not been executed with fresh real data in this runtime.

## Audit of supplied results
`python audit_existing_results.py` recomputes metrics from the supplied held-out predictions (not raw data). All seven consistency checks per cohort pass. It cannot prove origin of training data or reproduce a fit without input files. The old CONTENT model fails the RMSE criterion, while SMOCC and combined pass their internal recorded validation/test comparisons. See `EXISTING_RESULTS_AUDIT.json`.

## Operations simulation
Existing Nandurbar reports preserved; not rerun because SimPy is absent and cannot be installed without network. Official district page https://zpnandurbar.maharashtra.gov.in/en/women-and-child-development-department-2/ corroborates 95 sectors and 2,563 centres; the project count differs between English (10) and Marathi (13) page text and requires reconciliation before use. Other public counts in the original ZIP have not been independently verified. Travel durations, referral waits, staffing availability and arrival rates are not field-calibrated. They must not be inferred from weight predictions or population prevalence. Obtain anonymous operational logs for calibration and sensitivity validation.

## Tests in this runtime
16 growth-related tests passed, with one warning about an empty summary slice. Full test collection blocked by missing SimPy. Added tests for future-date leakage, missing external IDs and India filtering. Previous results and artifacts are retained; no newly trained real model was generated.
