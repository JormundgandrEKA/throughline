'use strict';
// Synthetic intake rehearsal. Only invented IDs, week offsets and test flags.
// Never accepts files. Missing results do not overwrite earlier observations.
function syntheticLedger(){
  const rows=[];
  for(let i=0;i<100;i++){
    const id='SIM-'+String(i+1).padStart(3,'0');
    const joined=i<40&&i%3===0;
    rows.push({id,week:0,a:i<60,b:i%4===0?null:(i<40||i>=70)});
    if(i%5===0)rows.push({id,week:0});
    if(i%4===0)rows.push({id,week:2,b:i<40||i>=70});
    if(i<40)rows.push({id,week:3,approached:true});
    if(i<40&&i%2===0)rows.push({id,week:4,agreed:true});
    if(i<40&&i%2===0&&joined)rows.push({id,week:6,enrolled:true});
  }
  return rows;
}
function replay(rows,week){
  const observed=new Map();
  for(const row of rows.filter(x=>x.week<=week).sort((a,b)=>a.week-b.week)){
    const current=observed.get(row.id)||{};
    for(const [k,v] of Object.entries(row))if(v!=null)current[k]=v;
    observed.set(row.id,current);
  }
  const all=[...observed.values()],count=fn=>all.filter(fn).length;
  const yes=count(x=>x.a===true&&x.b===true),no=count(x=>x.a===false||x.b===false);
  return {n:all.length,duplicates:rows.filter(x=>x.week===0).length-all.length,
    yes,no,unknown:all.length-no-yes,approached:count(x=>x.approached),agreed:count(x=>x.agreed),
    enrolled:count(x=>x.enrolled),missingB:count(x=>x.b==null)};
}
function rehearsal(){
  const out=h('div'),rows=syntheticLedger();
  function show(w){
    const s=replay(rows,w);
    out.replaceChildren(line('Week '+w+' · '+s.n+' unique referrals',s.duplicates+' repeated entries merged · '+s.missingB+' missing rule B'),
      line('Joint checks',s.yes+' pass · '+s.no+' fail · '+s.unknown+' unresolved'),
      line('Same referral cohort',s.approached+' approached → '+s.agreed+' agreed → '+s.enrolled+' enrolled so far'),
      h('p',{},w<2?'No future results included. A known failure remains a failure even with another result missing.':'60 pass A and 70 pass B. Separate counts allow 30–60 to pass both. Linked records show exactly 40.'),
      h('p',{class:'muted'},w<6?'Enrollment follow-up is incomplete. Do not treat the current zero as a final rate.':'Seven of the 20 who agreed enrolled by week 6. A reason for the other 13 is unknown.'));
  }
  show(0);
  return h('details',{class:'checks'},h('summary',{},'Try a fictional referral cohort'),
    h('p',{},'Separate teaching example · 120 intake entries, two fictional rules. Change the cutoff to see only what was known then. This never changes your request.'),
    h('div',{class:'row'},[0,2,4,6].map(w=>action('Week '+w,()=>show(w)))),out);
}
