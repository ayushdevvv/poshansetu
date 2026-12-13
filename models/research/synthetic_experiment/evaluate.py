"""Synthetic-only experiment; never used as evidence of real-world accuracy."""
import pandas as pd, numpy as np, json
from pathlib import Path
from sklearn.ensemble import RandomForestRegressor, ExtraTreesRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
p=Path(__file__).parent
d=pd.read_csv(p/'measurements.csv',parse_dates=['measurement_date']); d=d[d.weight_kg.between(.3,40)&d.age_days.between(0,1826)].drop_duplicates(['child_id','measurement_date'],keep=False).sort_values(['child_id','measurement_date']); g=d.groupby('child_id'); d['prev']=g.weight_kg.shift();d['gap']=(d.measurement_date-g.measurement_date.shift()).dt.days;d['change']=d.weight_kg-d.prev;d['target']=g.weight_kg.shift(-1);d['horizon']=(g.measurement_date.shift(-1)-d.measurement_date).dt.days;d=d[d.horizon.between(23,37)&d.gap.gt(0)].dropna();ids=np.random.default_rng(42).permutation(sorted(d.child_id.unique()));a,b=int(len(ids)*.7),int(len(ids)*.85);tr,va,te=[d[d.child_id.isin(x)] for x in (ids[:a],ids[a:b],ids[b:])];cols=['age_days','weight_kg','prev','gap','change'];models={'direct_rf':RandomForestRegressor(n_estimators=160,min_samples_leaf=6,random_state=42,n_jobs=2),'gain_rf':RandomForestRegressor(n_estimators=160,min_samples_leaf=6,random_state=42,n_jobs=2),'gain_extra_trees':ExtraTreesRegressor(n_estimators=160,min_samples_leaf=6,random_state=42,n_jobs=2)}
def score(y,p):return {'mae':float(mean_absolute_error(y,p)),'rmse':float(mean_squared_error(y,p)**.5)}
def predict(k,x):return models[k].predict(x[cols])+(x.weight_kg if k.startswith('gain') else 0)
for k,m in models.items():m.fit(tr[cols],tr.target-(tr.weight_kg if k.startswith('gain') else 0))
v={k:score(va.target,predict(k,va)) for k in models};winner=min(v,key=lambda k:v[k]['mae']);result={'synthetic_only':True,'children':list(map(len,[ids[:a],ids[a:b],ids[b:]])),'validation':v,'selected':winner,'test_selected':score(te.target,predict(winner,te)),'test_persistence':score(te.target,te.weight_kg),'test_direct_rf':score(te.target,predict('direct_rf',te))};(p/'results.json').write_text(json.dumps(result,indent=2));print(result)
