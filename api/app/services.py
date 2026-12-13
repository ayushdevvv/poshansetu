import csv, io, json, statistics, re, math
from collections import defaultdict
from datetime import date, datetime, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from .models import Centre, Child, Measurement, DCSMonthly, Action, Referral, DistrictMetric, AuditLog
from .timeutils import utcnow

DCS_WEIGHTS = {"plausibility": .25, "digit_heaping": .20, "velocity": .20, "benchmark_fit": .20, "timeliness": .15}
class DataValidationError(ValueError): pass

def audit(db, user_id, event, entity_type, entity_id="", detail=None):
    db.add(AuditLog(user_id=user_id, event=event, entity_type=entity_type, entity_id=str(entity_id), detail=json.dumps(detail or {})))

def _consecutive_months(a: str, b: str) -> bool:
    ya,ma=map(int,a.split('-')); yb,mb=map(int,b.split('-'))
    return (ya*12+ma)-(yb*12+mb)==1

def calculate_dcs(db: Session, centre: Centre, period: str) -> dict:
    year, month = map(int, period.split("-"))
    start = date(year, month, 1)
    end = date(year + (month == 12), (month % 12) + 1, 1)
    rows = db.scalars(select(Measurement).where(Measurement.centre_id == centre.id, Measurement.measurement_date >= start, Measurement.measurement_date < end)).all()
    children = db.scalars(select(Child).where(Child.centre_id == centre.id, Child.active == True)).all()
    enrolled = max(centre.enrolled_children, len(children))
    flags=[]; components={}
    if len(rows) >= 10:
        invalid = sum(1 for r in rows if r.weight_kg <= 0 or r.weight_kg > 40 or (r.height_cm is not None and not 30 <= r.height_cm <= 140))
        components["plausibility"] = max(0.0, 1 - invalid / len(rows))
        if invalid: flags.append("measurement_range_review")
        # Digit-heaping needs a comparable, device-aware local reference distribution.
        # Do not infer it from rounding alone: scale resolution naturally creates rounded values.
        components["digit_heaping"] = None
        flags.append("digit_heaping_reference_not_available")
        by_child=defaultdict(list)
        for row in rows: by_child[row.child_id].append(row)
        pairs=[]; unusual=0
        for values in by_child.values():
            values.sort(key=lambda x:x.measurement_date)
            for before, after in zip(values, values[1:]):
                days=(after.measurement_date-before.measurement_date).days
                if days <= 0: continue
                pairs.append((before,after))
                if days <= 45 and abs(after.weight_kg-before.weight_kg) > 3.0: unusual += 1
        components["velocity"] = max(0.0,1-unusual/max(1,len(pairs))) if pairs else None
        if unusual: flags.append("growth_velocity_review")
        # Benchmark fit requires a matched, comparable district benchmark. Do not invent one.
        components["benchmark_fit"] = None
        flags.append("benchmark_not_available")
        measured=len({r.child_id for r in rows})
        components["timeliness"] = min(1.0, measured/max(1,enrolled))
        available={k:v for k,v in components.items() if v is not None}
        total_weight=sum(DCS_WEIGHTS[k] for k in available)
        score=100*sum(DCS_WEIGHTS[k]*v for k,v in available.items())/total_weight if total_weight else None
        if len(available)<4: flags.append("limited_component_coverage")
        status="insufficient_data" if score is None else "adequate" if score>=75 else "watch" if score>=60 else "support_review"
    else:
        components={k:None for k in DCS_WEIGHTS}; score=None; status="insufficient_data"
        flags.append("fewer_than_10_measurements_in_month")
    return {"period":period,"score":round(score,1) if score is not None else None,"status":status,"components":components,"component_count":len([v for v in components.values() if v is not None]),"provisional":len([v for v in components.values() if v is not None])<5,"flags":flags,"measurement_count":len(rows),"enrolled_count":enrolled}

def refresh_dcs(db: Session, centre: Centre, period: str) -> dict:
    result=calculate_dcs(db,centre,period)
    record=db.scalar(select(DCSMonthly).where(DCSMonthly.centre_id==centre.id,DCSMonthly.period==period))
    if record is None:
        record=DCSMonthly(centre_id=centre.id,period=period); db.add(record)
    record.score=result["score"]; record.status=result["status"]
    record.components_json=json.dumps(result["components"]); record.flags_json=json.dumps(result["flags"])
    db.flush()
    history=db.scalars(select(DCSMonthly).where(DCSMonthly.centre_id==centre.id).order_by(DCSMonthly.period.desc()).limit(2)).all()
    trigger=result["score"] is not None and result["score"]<50
    if not trigger and len(history)>=2 and all(x.score is not None and x.score<60 for x in history):
        trigger=_consecutive_months(history[0].period,history[1].period)
    if trigger:
        record.status="support_review"
        existing=db.scalar(select(Action).where(Action.centre_id==centre.id,Action.title=="Centre measurement quality review",Action.status.in_(["open","in_progress"])))
        if not existing:
            child_id=db.scalar(select(Child.id).where(Child.centre_id==centre.id).limit(1))
            if child_id:
                db.add(Action(child_id=child_id,centre_id=centre.id,title="Centre measurement quality review",description="Review measurement practice and equipment. A low score routes support, never a penalty.",severity="amber",owner_role="supervisor",due_at=utcnow()+timedelta(days=14),status="open",provenance="derived"))
    db.flush(); return result

def dashboard_summary(db: Session, centre_ids: list[int] | None = None) -> dict:
    centre_query=select(Centre)
    if centre_ids is not None: centre_query=centre_query.where(Centre.id.in_(centre_ids))
    centres=db.scalars(centre_query).all()
    ids=[c.id for c in centres]
    children=db.scalar(select(func.count(Child.id)).where(Child.centre_id.in_(ids))) if ids else 0
    open_actions=db.scalar(select(func.count(Action.id)).where(Action.centre_id.in_(ids),Action.status.in_(["open","in_progress"]))) if ids else 0
    open_referrals=db.scalar(select(func.count(Referral.id)).where(Referral.centre_id.in_(ids),Referral.status.notin_(["closed","cancelled"]))) if ids else 0
    period=date.today().strftime("%Y-%m")
    scores=db.scalars(select(DCSMonthly).where(DCSMonthly.period==period,DCSMonthly.centre_id.in_(ids))).all() if ids else []
    values=[x.score for x in scores if x.score is not None]
    return {"district":centres[0].district if centres else "No district selected","state":centres[0].state if centres else "","centre_count":len(centres),"child_count":children,"open_actions":open_actions,"open_referrals":open_referrals,"average_dcs":round(statistics.mean(values),1) if values else None,"period":period,"provenance":"synthetic_demo" if any(c.provenance=="synthetic_demo" for c in centres) else "public_aggregate"}

def list_centre_data(db: Session, centre_ids: list[int] | None = None) -> list[dict]:
    result=[]
    q=select(Centre).order_by(Centre.name)
    if centre_ids is not None: q=q.where(Centre.id.in_(centre_ids))
    for c in db.scalars(q).all():
        period=date.today().strftime("%Y-%m")
        dcs=db.scalar(select(DCSMonthly).where(DCSMonthly.centre_id==c.id,DCSMonthly.period==period))
        child_count=db.scalar(select(func.count(Child.id)).where(Child.centre_id==c.id)) or 0
        actions=db.scalar(select(func.count(Action.id)).where(Action.centre_id==c.id,Action.status.in_(["open","in_progress"]))) or 0
        result.append({"id":c.id,"code":c.code,"name":c.name,"district":c.district,"block":c.block_name,"map_x":c.map_x,"map_y":c.map_y,"enrolled_children":c.enrolled_children or child_count,"child_count":child_count,"aww_count":c.aww_count,"asha_count":c.asha_count,"anm_count":c.anm_count,"operational_awc":c.operational_awc,"dcs":dcs.score if dcs else None,"dcs_status":dcs.status if dcs else "not_calculated","components":json.loads(dcs.components_json) if dcs else {},"component_count":len([v for v in json.loads(dcs.components_json).values() if v is not None]) if dcs else 0,"flags":json.loads(dcs.flags_json) if dcs else [],"open_actions":actions,"provenance":c.provenance})
    return result

def preview_csv(content: bytes, kind: str) -> dict:
    if len(content)>10*1024*1024: raise DataValidationError("File exceeds the 10 MB upload limit.")
    try: text=content.decode("utf-8-sig")
    except UnicodeDecodeError: raise DataValidationError("Use a UTF-8 CSV file.")
    reader=csv.DictReader(io.StringIO(text))
    if not reader.fieldnames: raise DataValidationError("The CSV needs a header row.")
    normalized_headers={x:re.sub(r"[^a-z0-9]+","_",x.lower()).strip("_") for x in reader.fieldnames}
    prohibited=[x for x,norm in normalized_headers.items() if any(w in norm for w in ["aadhaar","aadhar","phone","mobile","parent_name","child_name","mother_name","guardian_name","beneficiary_name","family_name","address","email","contact_number"])]
    if prohibited: raise DataValidationError("Remove direct identifiers before importing: "+", ".join(prohibited))
    rows=list(reader)
    if len(rows)>50000: raise DataValidationError("A single import is limited to 50,000 rows.")
    required=( {"centre_code","pseudonymous_id","measurement_date","weight_kg"} if kind=="measurements" else {"centre_code","centre_name","district","state","block_name"} if kind=="centres" else {"district","district_code","period","indicator","value","source"} )
    missing=required-set(reader.fieldnames)
    if missing: raise DataValidationError("Missing required columns: "+", ".join(sorted(missing)))
    errors=[]; valid=0; duplicates=0; seen=set()
    for i,row in enumerate(rows,start=2):
        try:
            if kind=="measurements":
                measured_on=date.fromisoformat(row["measurement_date"]); weight=float(row["weight_kg"])
                if measured_on > date.today() + timedelta(days=1): raise ValueError("measurement_date cannot be in the future")
                if not .3<=weight<=40: raise ValueError("weight outside broad import screening range")
                if not row.get("birth_date") and not row.get("age_months"):
                    raise ValueError("provide age_months or birth_date for each child record")
                if row.get("birth_date"):
                    birth=date.fromisoformat(row["birth_date"])
                    if birth > measured_on: raise ValueError("birth_date cannot be after measurement_date")
                    if (measured_on-birth).days > 60*31: raise ValueError("age exceeds 60 months")
                if row.get("age_months") and not 0 <= float(row["age_months"]) <= 60:
                    raise ValueError("age_months must be between 0 and 60 for this import template")
                if row.get("height_cm") and not 30 <= float(row["height_cm"]) <= 140:
                    raise ValueError("height_cm outside broad import screening range")
                if row.get("device_resolution_kg") and not 0 < float(row["device_resolution_kg"]) <= 1:
                    raise ValueError("device_resolution_kg must be between 0 and 1")
                if row.get("sex") and row["sex"].upper() not in {"M","F","MALE","FEMALE","U","UNKNOWN"}:
                    raise ValueError("sex must be M, F or U")
                key=(row["centre_code"],row["pseudonymous_id"],row["measurement_date"])
            elif kind=="centres":
                if not row["centre_code"].strip() or not row["centre_name"].strip(): raise ValueError("centre_code and centre_name are required")
                if row.get("enrolled_children") and int(row["enrolled_children"]) < 0: raise ValueError("enrolled_children cannot be negative")
                if row.get("operational_awc") and row["operational_awc"].strip().lower() not in {"1","0","true","false","yes","no","y","n"}: raise ValueError("operational_awc must be true/false or 1/0")
                for field in ("aww_count","asha_count","anm_count"):
                    if row.get(field) and int(row[field]) < 0: raise ValueError(f"{field} cannot be negative")
                for field in ("map_x","map_y"):
                    if row.get(field) and not 0 <= float(row[field]) <= 100: raise ValueError(f"{field} must be between 0 and 100")
                key=(row["centre_code"].strip(),)
            else:
                if not re.match(r"^\d{4}-(0[1-9]|1[0-2])$",row["period"]): raise ValueError("period must be YYYY-MM")
                metric_value=float(row["value"])
                if not math.isfinite(metric_value): raise ValueError("value must be a finite number")
                source_url=(row.get("source_url") or "").strip()
                if source_url and not source_url.startswith(("https://","http://")): raise ValueError("source_url must start with http:// or https://")
                key=(row["district_code"],row["period"],row["indicator"],row["source"])
            if key in seen: duplicates+=1; continue
            seen.add(key); valid+=1
        except Exception as exc:
            if len(errors)<30: errors.append({"row":i,"message":str(exc)})
    return {"kind":kind,"total_rows":len(rows),"valid_rows":valid,"duplicate_rows":duplicates,"error_rows":len(rows)-valid-duplicates,"errors":errors,"columns":reader.fieldnames,"sample":rows[:5],"ready":valid>0 and not errors}

def commit_csv(db: Session, content: bytes, kind: str, source_url: str, user_id: int | None) -> dict:
    preview=preview_csv(content,kind)
    if not preview["ready"]: raise DataValidationError("Resolve the invalid rows before importing.")
    reader=csv.DictReader(io.StringIO(content.decode("utf-8-sig"))); imported=0; skipped=0
    if kind=="centres":
        for row in reader:
            code=row["centre_code"].strip()
            centre=db.scalar(select(Centre).where(Centre.code==code))
            values={"name":row["centre_name"].strip(),"district":row["district"].strip(),"state":row["state"].strip(),"block_name":row["block_name"].strip(),"enrolled_children":int(row.get("enrolled_children") or 0),"aww_count":int(row.get("aww_count") or 1),"asha_count":int(row.get("asha_count") or 1),"anm_count":int(row.get("anm_count") or 1),"operational_awc":(row.get("operational_awc") or "true").strip().lower() in {"1","true","yes","y"},"map_x":float(row.get("map_x") or 0),"map_y":float(row.get("map_y") or 0),"provenance":"public_aggregate"}
            if centre:
                for key,value in values.items(): setattr(centre,key,value)
                skipped+=1
            else:
                db.add(Centre(code=code,**values)); imported+=1
    elif kind=="measurements":
        for row in reader:
            centre=db.scalar(select(Centre).where(Centre.code==row["centre_code"]))
            if not centre:
                raise DataValidationError(f"Centre code {row['centre_code']} is not registered. Import centre records before measurements.")
            child=db.scalar(select(Child).where(Child.pseudonymous_id==row["pseudonymous_id"]))
            if child and child.centre_id != centre.id:
                raise DataValidationError(f"Pseudonymous child {row['pseudonymous_id']} is already assigned to a different centre.")
            if not child:
                if row.get("birth_date"): birth=date.fromisoformat(row["birth_date"])
                elif row.get("age_months"): birth=date.fromisoformat(row["measurement_date"])-timedelta(days=float(row["age_months"])*30.4375)
                else: raise DataValidationError("Each new child needs birth_date or age_months.")
                child=Child(pseudonymous_id=row["pseudonymous_id"],centre_id=centre.id,birth_date=birth,sex=(row.get("sex") or "U").upper(),provenance="authorised_pseudonymous_import")
                db.add(child); db.flush()
            measure_date=date.fromisoformat(row["measurement_date"])
            exists=db.scalar(select(Measurement.id).where(Measurement.child_id==child.id,Measurement.measurement_date==measure_date))
            if exists: skipped+=1; continue
            db.add(Measurement(child_id=child.id,centre_id=centre.id,measurement_date=measure_date,weight_kg=float(row["weight_kg"]),height_cm=float(row["height_cm"]) if row.get("height_cm") else None,device_resolution_kg=float(row["device_resolution_kg"]) if row.get("device_resolution_kg") else None,source=row.get("source") or "csv_import",provenance="authorised_pseudonymous_import",recorded_by=user_id)); imported+=1
    else:
        for row in reader:
            item=db.scalar(select(DistrictMetric).where(DistrictMetric.district_code==row["district_code"],DistrictMetric.period==row["period"],DistrictMetric.indicator==row["indicator"],DistrictMetric.source==row["source"]))
            if item:
                item.district=row["district"]; item.value=float(row["value"]); item.unit=row.get("unit") or "count"; item.source_url=row.get("source_url") or source_url; item.provenance="public_aggregate"; skipped+=1
            else:
                item=DistrictMetric(district=row["district"],district_code=row["district_code"],period=row["period"],indicator=row["indicator"],value=float(row["value"]),unit=row.get("unit") or "count",source=row["source"],source_url=row.get("source_url") or source_url,provenance="public_aggregate")
                db.add(item); imported+=1
    audit(db,user_id,"csv_import","dataset",kind,{"imported":imported,"skipped":skipped,"source_url":source_url})
    return {"imported":imported,"skipped":skipped,"kind":kind,"provenance":"public_aggregate"}

def create_child_alerts(db: Session, child: Child):
    rows=db.scalars(select(Measurement).where(Measurement.child_id==child.id).order_by(Measurement.measurement_date.desc()).limit(2)).all()
    if len(rows)<2: return
    newer,older=rows[0],rows[1]
    if (newer.measurement_date-older.measurement_date).days>=20 and newer.weight_kg<=older.weight_kg:
        existing=db.scalar(select(Action.id).where(Action.child_id==child.id,Action.title=="Growth pattern requires review",Action.status.in_(["open","in_progress"])))
        if not existing:
            db.add(Action(child_id=child.id,centre_id=child.centre_id,title="Growth pattern requires review",description="No increase is recorded across the latest two measurements. Verify measurement quality and arrange qualified review. This is not a diagnosis.",severity="amber",owner_role="worker",due_at=utcnow()+timedelta(days=7),status="open",provenance="derived"))

def record_measurement(db: Session, child: Child, user_id: int | None, payload: dict):
    d=date.fromisoformat(payload["measurement_date"]); weight=float(payload["weight_kg"])
    if d>date.today()+timedelta(days=1): raise DataValidationError("Measurement date cannot be in the future.")
    if not .3<=weight<=40: raise DataValidationError("Weight must be between 0.3 and 40 kg for import screening. This is not a WHO clinical threshold.")
    if db.scalar(select(Measurement.id).where(Measurement.child_id==child.id,Measurement.measurement_date==d)): raise DataValidationError("A measurement already exists for this child on that date.")
    row=Measurement(child_id=child.id,centre_id=child.centre_id,measurement_date=d,weight_kg=weight,height_cm=payload.get("height_cm"),device_resolution_kg=payload.get("device_resolution_kg"),source="worker_entry",provenance="entered_by_worker",recorded_by=user_id)
    db.add(row); db.flush(); create_child_alerts(db,child); audit(db,user_id,"measurement_recorded","measurement",row.id,{"child_id":child.id})
    centre=db.get(Centre,child.centre_id); refresh_dcs(db,centre,d.strftime("%Y-%m")); return row

def apply_due_escalations(db: Session, user_id: int | None = None, centre_ids: list[int] | None = None) -> int:
    """Apply proposal-aligned role escalation to all or explicitly scoped centres."""
    now=utcnow(); changed=0
    query=select(Action).where(Action.status.in_(["open","in_progress"]))
    if centre_ids is not None: query=query.where(Action.centre_id.in_(centre_ids))
    rows=db.scalars(query).all()
    for action in rows:
        age_days=(now-action.created_at).total_seconds()/86400 if action.created_at else 0
        next_role=None; next_level=action.escalation_level
        if action.severity=="red":
            if age_days>=14 and action.escalation_level<3:
                next_role="district_officer"; next_level=3
            elif age_days>=7 and action.escalation_level<2:
                next_role="cdpo"; next_level=2
        elif action.severity=="amber":
            if age_days>=14 and action.escalation_level<2:
                next_role="cdpo"; next_level=2
            elif age_days>=10 and action.escalation_level<1:
                next_role="supervisor"; next_level=1
        if next_role:
            old_role=action.owner_role
            action.owner_role=next_role; action.escalation_level=next_level; action.updated_at=now
            audit(db,user_id,"action_escalated","action",action.id,{"from":old_role,"to":next_role,"age_days":round(age_days,1)})
            changed+=1
    if changed: db.flush()
    return changed
