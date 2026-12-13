from datetime import date, timedelta
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.database import Base
from app.models import Centre, Child, Measurement
from app.services import calculate_dcs, preview_csv, _consecutive_months, DataValidationError

@pytest.fixture
def db():
    engine=create_engine("sqlite://",connect_args={"check_same_thread":False},poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session=sessionmaker(bind=engine,expire_on_commit=False)
    session=Session(); yield session; session.close(); Base.metadata.drop_all(engine)

def test_dcs_is_provisional_when_benchmark_and_heaping_reference_missing(db):
    c=Centre(code="T1",name="Test Centre",district="Test",state="Test",enrolled_children=10,provenance="synthetic_demo")
    db.add(c); db.flush(); today=date.today(); child_ids=[]
    for i in range(10):
        ch=Child(pseudonymous_id=f"T-{i}",centre_id=c.id,birth_date=today-timedelta(days=365),sex="F",provenance="synthetic_demo"); db.add(ch); db.flush()
        db.add(Measurement(child_id=ch.id,centre_id=c.id,measurement_date=today,weight_kg=8+i*.02,device_resolution_kg=.1,provenance="synthetic_demo"))
    db.flush()
    score=calculate_dcs(db,c,today.strftime("%Y-%m"))
    assert score["measurement_count"]==10
    assert score["components"]["benchmark_fit"] is None
    assert score["components"]["digit_heaping"] is None
    assert "benchmark_not_available" in score["flags"]
    assert "digit_heaping_reference_not_available" in score["flags"]
    assert score["score"] is not None

def test_measurement_csv_preview_accepts_pseudonymous_rows():
    raw=b"centre_code,pseudonymous_id,measurement_date,weight_kg,age_months,sex\nC1,P-001,2026-11-10,8.2,14,F\n"
    result=preview_csv(raw,"measurements")
    assert result["ready"] is True
    assert result["valid_rows"]==1

def test_csv_preview_rejects_direct_identifiers():
    raw=b"centre_code,child_name,pseudonymous_id,measurement_date,weight_kg\nC1,Test,P1,2026-11-10,8.2\n"
    with pytest.raises(DataValidationError): preview_csv(raw,"measurements")

def test_district_period_validation():
    raw=b"district,district_code,period,indicator,value,source\nNandurbar,MH-497,2026-11,awc_count,2563,public report\n"
    assert preview_csv(raw,"district_metrics")["ready"]
    bad=b"district,district_code,period,indicator,value,source\nNandurbar,MH-497,2026-13,awc_count,2563,public report\n"
    result=preview_csv(bad,"district_metrics")
    assert not result["ready"]

def test_months_must_be_consecutive():
    assert _consecutive_months("2026-12","2026-11")
    assert not _consecutive_months("2026-12","2026-10")

def test_centre_register_csv_creates_and_updates_centres(db):
    from app.services import commit_csv
    raw = (
        b"centre_code,centre_name,district,state,block_name,enrolled_children,aww_count,asha_count,anm_count,operational_awc,map_x,map_y\n"
        b"NDB-001,Demo AWC,Nandurbar,Maharashtra,Akrani,24,1,1,1,true,22,35\n"
    )
    preview = preview_csv(raw, "centres")
    assert preview["ready"] is True
    result = commit_csv(db, raw, "centres", "https://example.gov/centres.csv", None)
    assert result["imported"] == 1
    centre = db.scalar(select(Centre).where(Centre.code == "NDB-001"))
    assert centre is not None
    assert centre.block_name == "Akrani"
    assert centre.map_x == 22


def test_measurement_csv_requires_registered_centre(db):
    raw = b"centre_code,pseudonymous_id,measurement_date,weight_kg,age_months,sex\nMISSING,P-001,2026-11-10,8.2,14,F\n"
    from app.services import commit_csv
    with pytest.raises(DataValidationError, match="Import centre records before measurements"):
        commit_csv(db, raw, "measurements", "", None)
