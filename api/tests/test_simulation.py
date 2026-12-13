import pytest
simpy=pytest.importorskip("simpy")
from app.simulation import run_what_if

def test_simulation_returns_comparable_scenarios():
    result=run_what_if({"alerts_per_day":3,"workers":3,"referral_slots":1,"horizon_days":3},seeds=2)
    assert result["calibrated"] is False
    assert len(result["scenarios"])==24
    assert all(x["runs"]==2 for x in result["scenarios"])
    assert result["scenario_count"]==8
    assert len(result["sensitivity_levels"])==3
