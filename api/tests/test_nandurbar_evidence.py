from app.nandurbar import evidence

def test_evidence():
    data=evidence()
    assert data['calibrated'] is False
    assert len(data['scenarios']) == 21
    assert {r['load_level'] for r in data['scenarios']} == {'low','base','high'}
    assert all(0 <= r['sla_completed_pct_median'] <= 100 for r in data['scenarios'])
    assert all(r['metric'] != 'icds_projects' for r in data['observations'])
