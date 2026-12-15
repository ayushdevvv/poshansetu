"""Operational what-if simulator. All uncalibrated inputs are explicitly labelled assumptions."""

from __future__ import annotations
import random, statistics
from dataclasses import dataclass

try:
    import simpy
except ImportError:  # Local environment may not have installed requirements yet.
    simpy = None


@dataclass
class Config:
    alerts_per_day: float = 8
    workers: int = 5
    referral_slots: int = 1
    visit_duration_hours: float = 0.5
    round_trip_travel_hours: float = 1.0
    referral_processing_hours: float = 2.0
    referral_rate: float = 0.12
    urgent_share: float = 0.25
    sla_hours: float = 72
    horizon_days: int = 30


def _one_run(
    cfg: Config,
    seed: int,
    priority_first: bool = False,
    extra_workers: int = 0,
    referral_slots_plus: int = 0,
    travel_factor: float = 1.0,
    events=None,
):
    if simpy is None:
        raise RuntimeError(
            "Install the requirements to enable the operations simulator."
        )
    rng = random.Random(seed)
    env = simpy.Environment()
    workers = simpy.PriorityResource(env, capacity=cfg.workers + extra_workers)
    facilities = simpy.Resource(env, capacity=cfg.referral_slots + referral_slots_plus)
    completion_hours = []
    urgent_first = []
    referral_waits = []
    total = 0
    referred = 0
    referral_closed = 0
    from collections import deque

    free = deque(range(workers.capacity))

    def emit(case, state, worker=None, urgent=False):
        if events is not None:
            events.append(
                dict(
                    time=round(env.now, 5),
                    case=case,
                    worker=worker,
                    phase=state,
                    home=(case - 1) % 8,
                    urgent=urgent,
                )
            )

    # Arrival intervals follow the bounded random schedule in arrival_process.
    def case_process(case_id, urgent, arrival):
        nonlocal total, referred, referral_closed
        total += 1
        emit(case_id, "waiting", urgent=urgent)
        priority = 0 if urgent else 1
        with workers.request(priority=priority if priority_first else 0) as req:
            yield req
            worker = free.popleft()
            leg = cfg.round_trip_travel_hours * travel_factor / 2
            emit(case_id, "outbound", worker, urgent)
            yield env.timeout(leg)
            emit(case_id, "visit", worker, urgent)
            yield env.timeout(cfg.visit_duration_hours)
            emit(case_id, "returning", worker, urgent)
            yield env.timeout(leg)
            emit(case_id, "available", worker, urgent)
            free.append(worker)
        done = env.now
        completion_hours.append(max(0.0, done - arrival))
        if urgent:
            urgent_first.append(max(0.0, done - arrival))
        if rng.random() < cfg.referral_rate:
            referred += 1
            emit(case_id, "referral_queue", urgent=urgent)
            r0 = env.now
            with facilities.request() as facility_req:
                yield facility_req
                emit(case_id, "facility", urgent=urgent)
                yield env.timeout(cfg.referral_processing_hours)
            referral_waits.append(env.now - r0)
            referral_closed += 1
            emit(case_id, "resolved", urgent=urgent)

    def arrival_process():
        case_id = 0
        for day in range(cfg.horizon_days):
            count = int(cfg.alerts_per_day)
            if rng.random() < cfg.alerts_per_day - int(cfg.alerts_per_day):
                count += 1
            for _ in range(count):
                yield env.timeout(rng.random() * 24 / max(1, count))
                urgent = rng.random() < cfg.urgent_share
                case_id += 1
                env.process(case_process(case_id, urgent, env.now))
            # Advance to the next 24-hour day boundary.
            yield env.timeout(max(0, (day + 1) * 24 - env.now))

    env.process(arrival_process())
    env.run(until=cfg.horizon_days * 24 + cfg.sla_hours + 72)
    sla = sum(1 for x in completion_hours if x <= cfg.sla_hours) / max(total, 1) * 100
    return {
        "cases": total,
        "urgent_cases": len(urgent_first),
        "first_visit_sla_pct": round(sla, 1),
        "mean_first_visit_hours": (
            round(statistics.mean(completion_hours), 2) if completion_hours else 0
        ),
        "p90_first_visit_hours": (
            round(
                sorted(completion_hours)[
                    min(len(completion_hours) - 1, int(0.9 * len(completion_hours)))
                ],
                2,
            )
            if completion_hours
            else 0
        ),
        "urgent_mean_first_visit_hours": (
            round(statistics.mean(urgent_first), 2) if urgent_first else 0
        ),
        "referrals": referred,
        "referral_closure_pct": round(referral_closed / max(referred, 1) * 100, 1),
        "mean_referral_wait_hours": (
            round(statistics.mean(referral_waits), 2) if referral_waits else 0
        ),
        "worker_utilisation_estimate_pct": round(
            min(
                100,
                (
                    total
                    * (
                        cfg.visit_duration_hours
                        + cfg.round_trip_travel_hours * travel_factor
                    )
                )
                / (max(1, cfg.workers + extra_workers) * cfg.horizon_days * 8)
                * 100,
            ),
            1,
        ),
    }


def run_what_if(payload: dict, seeds: int = 20) -> dict:
    cfg = Config(**{k: v for k, v in payload.items() if k in Config.__annotations__})
    scenarios = [
        ("Baseline", False, 0, 0, 1.0),
        ("Priority first", True, 0, 0, 1.0),
        ("Optimised visit routing", False, 0, 0, 0.85),
        ("Add one field worker", False, 1, 0, 1.0),
        ("Add one referral slot", False, 0, 1, 1.0),
        ("Priority + route optimisation", True, 0, 0, 0.85),
        ("Priority + extra worker + route", True, 1, 0, 0.85),
        ("Combined operations", True, 1, 1, 0.85),
    ]
    levels = [("Low demand", 0.7), ("Typical demand", 1.0), ("High demand", 1.3)]
    results = []
    playback = []
    for level, multiplier in levels:
        level_cfg = Config(
            **{
                **cfg.__dict__,
                "alerts_per_day": max(0.1, cfg.alerts_per_day * multiplier),
            }
        )
        for name, priority, extra, slots, travel in scenarios:
            runs = []
            for seed in range(seeds):
                trace = [] if seed == 0 and name == "Baseline" else None
                result = _one_run(
                    level_cfg, seed, priority, extra, slots, travel, trace
                )
                if trace is not None:
                    playback.append(make_trace(level_cfg, trace, level))
                runs.append(result)
            keys = [
                "cases",
                "first_visit_sla_pct",
                "mean_first_visit_hours",
                "p90_first_visit_hours",
                "urgent_mean_first_visit_hours",
                "referrals",
                "referral_closure_pct",
                "mean_referral_wait_hours",
                "worker_utilisation_estimate_pct",
            ]
            aggregate = {k: round(statistics.mean(r[k] for r in runs), 2) for k in keys}
            aggregate.update(
                {
                    "scenario": name,
                    "demand_level": level,
                    "runs": seeds,
                    "assumptions_only": True,
                }
            )
            results.append(aggregate)
    return {
        "playback": playback,
        "title": "District operations what-if simulation",
        "district": payload.get("district", "Illustrative district"),
        "horizon_days": cfg.horizon_days,
        "sensitivity_levels": ["Low demand", "Typical demand", "High demand"],
        "scenario_count": len(scenarios),
        "runs_per_scenario": seeds,
        "provenance": "assumed_inputs",
        "calibrated": False,
        "notice": "Illustrative scenario results only. Operational inputs require district pilot calibration and must not be used to make staffing or clinical decisions.",
        "scenarios": results,
    }


def make_trace(cfg, events, level):
    # Retain day one only on the wire. Include later completions for that cohort.
    first = {e["case"] for e in events if e["phase"] == "waiting" and e["time"] < 24}
    return {
        "events": [e for e in events if e["case"] in first],
        "workers": cfg.workers,
        "level": level,
        "seed": 0,
        "engine": "SimPy",
    }


def field_trace(payload):
    cfg = Config(
        **{
            **{k: v for k, v in payload.items() if k in Config.__annotations__},
            "horizon_days": 1,
        }
    )
    events = []
    _one_run(cfg, 0, events=events)
    return make_trace(cfg, events, "Typical demand")
