"""Offline research only. Usage: python tools/flow_reference.py path/to/registry"""
from pathlib import Path
import sys
import pandas as pd
base=Path(sys.argv[1])
s=pd.read_parquet(base/'studies.parquet',columns=['nct_id','study_type','overall_status','enrollment_type','enrollment'])
print(s.study_type.value_counts().head(),s.overall_status.value_counts().head(),s.enrollment_type.value_counts().head())
s=s[(s.study_type.str.lower()=='interventional') & (s.overall_status.str.lower()=='completed') & (s.enrollment_type.str.lower()=='actual')].set_index('nct_id')
d=pd.read_parquet(base/'milestones.parquet')
d=d[d.nct_id.isin(s.index) & d.title.isin(['STARTED','COMPLETED','NOT COMPLETED'])].copy()
d=d[d.groupby('nct_id').period.transform('nunique')==1].copy()
d['n']=pd.to_numeric(d['count'],errors='coerce')
d=d[d.groupby('nct_id').n.transform('count')==d.groupby('nct_id').n.transform('size')]
a=d.groupby(['nct_id','title']).n.sum().unstack()
a=a[(a.STARTED>=20)&(a.STARTED==pd.to_numeric(s.enrollment.reindex(a.index),errors='coerce'))&(a.STARTED==a.COMPLETED+a['NOT COMPLETED'])&(a.COMPLETED>=0)&(a['NOT COMPLETED']>=0)]
print(len(a),(a['NOT COMPLETED']/a.STARTED).quantile([.25,.5,.75]).to_dict())
