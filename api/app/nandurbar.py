"""Read-only, historical scenario evidence; never a live district forecast."""
import csv
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2] / 'models' / 'operations_simulation'

def evidence():
    with (ROOT / 'data/nandurbar_public_observations.csv').open() as f:
        observations = [r for r in csv.DictReader(f) if r['metric'] != 'icds_projects']
    with (ROOT / 'nandurbar_reports/scenario_comparison.csv').open() as f:
        scenarios = [{k: r[k] for k in ('load_level','scenario')} | {k: round(float(r[k]),2) for k in ('sla_completed_pct_median','sla_completed_pct_min','sla_completed_pct_max','median_alert_to_first_visit_hours_median','pending_backlog_median','worker_utilisation_pct_median')} for r in csv.DictReader(f)]
    return {'observations': observations, 'scenarios': scenarios, 'runs':20, 'calibrated':False, 'notice':'Historical public counts supplied by the team; not independently verified. Scenario results represent a modelled three-sector cluster, not measured district performance.'}
