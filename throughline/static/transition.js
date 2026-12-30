'use strict';
function baseline21(t){
  if(t.protocol)return t.protocol;
  const p=Lab.templates(S.site).find(x=>x.id===t.id);
  return {name:'Inferred from site template',version:0,source:'',screen:Lab.visit(p,-1),visits:p.offsets.map((_,i)=>Lab.visit(p,i))};
}
function test21(t,c,n){
  const old=t.transition,target=t.target;
  let run;
  try{
    t.transition=c&&n!=null?{...c,planTarget:n}:c;
    if(n!=null)t.target=n;
    run=datedRun({id:'plan21',name:'Capacity check',start:S.site.today,months:58,treatment_months:1,visits_per_month:1,needs:{}},0,{},true);
  }finally{
    if(old)t.transition=old;else delete t.transition;
    t.target=target;
  }
  if(!run||run.truncated)throw Error('Incomplete schedule. Check site screening assumptions and planning limits.');
  const visits=run.weeks.flatMap(w=>w.appointments).filter(a=>a.trial===t.id);
  const office=run.weeks.flatMap(w=>w.office).filter(a=>a.trial===t.id);
  const actions=run.actions.filter(a=>a.trial===t.id);
  const sum=rows=>rows.reduce((n,x)=>n+x.hours,0);
  return {visits,actions,office:sum(office),hours:sum(visits)+sum(office),unplaced:run.weeks.reduce((n,w)=>n+w.after,0),
    consent:sum(visits.filter(a=>a.reconsent)),training:sum(office.filter(a=>a.name.startsWith('Retraining'))),
    end:run.weeks.at(-1).date};
}
function capacity21(t,c){
  const today=dayIndex(S.site.today),end=dayIndex(t.enroll_end);
  const log=(t.log||[]).filter(x=>x.week<=S.site.today);
  const count=rows=>rows.reduce((n,x)=>n+(x.enrolled||0),0);
  const past=count(log),remaining=Math.max(0,t.target-past);
  if(t.status!=='Enrolling'||end<=today||!remaining)return ['No remaining open enrollment target. Review follow-up capacity below.'];
  const start=Math.max(dayIndex(t.start),today-90);
  const recent=log.filter(x=>dayIndex(x.week)>=start);
  const pace=Math.round(count(recent)*(end-today)/Math.max(1,today-start+1));
  const rows=['Recorded '+past+' of '+t.target+' · '+remaining+' remaining by '+t.enroll_end,
    'Recorded enrollments: '+count(recent)+' over '+(today-start+1)+' days ('+new Set(recent.map(x=>x.week)).size+' logged weeks). Missing weeks may be unreported.'];
  if(new Set(recent.map(x=>x.week)).size>=6)rows.push('Additional enrollment at the recorded pace ≈ '+pace+'. Descriptive extrapolation only.');
  else rows.push('Sparse reporting · fewer than six logged weeks. Pace estimate withheld.');
  const points=[...new Set([0,1,Math.floor(remaining/2),remaining,c.planTarget-past])].sort((a,b)=>a-b);
  let best=0,base=Infinity;
  for(const n of points){
    const before=test21(t,null,past+n);
    const run=test21(t,c,past+n);
    const demand=run.visits.filter(a=>a.id.startsWith(t.id+'-projected-'));
    const misses=demand.filter(a=>!a.date).length;
    const old=before.visits.filter(a=>a.id.startsWith(t.id+'-projected-'));
    if(!n)base=run.unplaced;
    if(n&&demand.length&&!misses&&run.unplaced<=base)best=n;
    rows.push(n+' additional · projected appointments unplaced '+old.filter(a=>!a.date).length+'/'+old.length+' → '+misses+'/'+demand.length+' · site-wide unplaced '+before.unplaced+' → '+run.unplaced+' h');
  }
  rows.splice(1,0,(best?'Largest sampled addition with all new appointments placed and no increase over revised zero-addition backlog: '+best+' of '+remaining+'.':'No positive sample fits all new appointments without increasing the revised zero-addition backlog.')+' This tests scheduling only. Existing conflicts still require review.');
  return rows;
}
function report21(t,c){
  const old=test21(t,null,c.planTarget),next=test21(t,c,c.planTarget);
  const rows=capacity21(t,c);
  if(dayIndex(t.enroll_end)+Math.max(c.protocol.visits.at(-1).day,c.original.visits.at(-1).day)>dayIndex(next.end)+6)rows.push('Partial horizon. Later work falls outside this comparison.');
  const net=next.hours-old.hours;
  const changes=scheduleChanges(c.original,c.protocol,Ops.library(S.site));
  const key=a=>a.id+' · '+a.nominal+' · '+a.label;
  const index=new Map(old.visits.map(a=>[key(a),a]));
  const detail=a=>a?(a.date||'Unplaced · '+a.reason)+' · '+a.hours+' h · '+a.tasks.join(', '):'—';
  const diff=[];
  for(const a of next.visits){
    const b=index.get(key(a));index.delete(key(a));
    if(detail(a)!==detail(b))diff.push(key(a)+' | '+detail(b)+' → '+detail(a));
  }
  for(const a of index.values())diff.push(key(a)+' | '+detail(a)+' → removed');
  const money=rows.some(x=>x.startsWith('Partial horizon'))?'Unpriced · incomplete horizon':c.low==null?'Unpriced · no site rate supplied':(()=>{
    const values=[net*c.low,net*c.high].sort((a,b)=>a-b);
    return 'Indicative labour change · '+c.currency+' '+values.map(x=>Math.round(x).toLocaleString('en-US')).join(' to ')+' at '+c.low+'–'+c.high+' per staff hour · '+c.basis;
  })();
  const outstanding=next.visits.filter(a=>a.reason==='Re-consent outstanding');
  return [
    ['Site capacity at the revised schedule',...rows,'These are sampled workloads with evenly spaced enrollment. No calibrated probability, hiring or additional sites assumed.'],
    ['Implementation at the selected enrollment level','Study planning total '+c.planTarget+' · original target '+t.target,t.name+' · '+c.original.name+' → '+c.protocol.name+' · effective '+c.date,
     'Scenario clock '+S.site.today+' · through week of '+next.end+' · weekly enrollment reconstructed at week start.',
     'Total study demand '+old.hours+' → '+next.hours+' staff hours ('+signedHours(net)+')',
     'Re-consent '+next.consent+' h including preparation, records and overlap · '+next.visits.filter(a=>a.reconsent).length+' projected sessions',
     'Retraining '+next.training+' h · '+c.minutes+' minutes per selected person',
     'Outstanding re-consent blocks '+outstanding.length+' appointments. Training bookings do not grant qualifications.',
     'Other visit and recurring work '+signedHours(net-next.training-next.consent),
     'Site-wide unplaced '+old.unplaced+' → '+next.unplaced+' hours',
     money,'Demand includes unplaced work. Rate scenarios exclude fees, overhead beyond the rate, delays, temporary staff and site contracts. Negative demand does not guarantee cash savings.'],
    ['Transition roster',...next.actions.map(a=>a.task+' · '+a.id+' · '+(a.due?'next revised visit '+a.due:a.missing+' h unplaced'))],
    ['Appointments needing review',...diff],
    ['Protocol differences',...changes.map(x=>x.kind+' · '+x.before+' → '+x.after)]
  ];
}
function implementationPage(){
  const trials=S.site.trials.filter(t=>t.status!=='Closed');
  if(!trials.length)return panel('Add an active study to start an implementation plan.');
  const picker=pick20(trials.map(t=>[t.id,t.name]),trials.find(t=>t.id===S.trial)?.id||trials.find(t=>t.transition)?.id||trials.find(t=>t.status==='Enrolling'&&t.target>(t.log||[]).reduce((n,r)=>n+r.enrolled,0))?.id||trials[0].id,'Ongoing study');
  const body=h('div');
  function load(){
    const t=trials.find(x=>x.id===picker.value);S.trial=t.id;
    const original=baseline21(t);
    function result(rows){
      const download=action('Export implementation report',()=>{
        const text=['Throughline 0.21 · fictional planning scenario',...rows.map(x=>x.join('\n'))].join('\n\n');
        const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
        h('a',{href:url,download:'site-implementation.txt'}).click();setTimeout(()=>URL.revokeObjectURL(url),2000);
      });
      const samples=rows[0].slice(1).filter(x=>x.includes(' additional · projected appointments'));
      const table=samples.length?h('div',{class:'labtable'},h('table',{},h('thead',{},h('tr',{},['Additional enrollments','New appointments unplaced · original → revised','Site hours unplaced · original → revised'].map(x=>h('th',{},x)))),
        h('tbody',{},samples.map(x=>h('tr',{},x.split(' · ').map(y=>h('td',{},y.replace('projected appointments unplaced ','').replace('site-wide unplaced ','')))))))):null;
      return panel(download,rows.map(([title,...lines],i)=>h('details',{open:i<2},h('summary',{},title+(i>=2?' · '+lines.length:'')),lines.filter(x=>!samples.includes(x)).map(x=>h('p',{},x)),i===0?table:null)));
    }
    if(t.transition){
      const c=t.transition;
      body.replaceChildren(panel(kicker('Saved planning snapshot · '+c.date),h('h2',{},c.protocol.name),
        h('p',{},'Calendar uses the transition. Retraining and re-consent remain projected. No credentials or completion records changed.'),
        action('View implementation calendar',()=>{S.implDate=c.date;go(11)}),
        action('Withdraw simulated plan',async()=>{
          if(!confirm('Restore the original projection and retain the withdrawn plan in study history?'))return;
          const copy=structuredClone(S.site);
          (t.withdrawnPlans??=[]).push(c);delete t.transition;await save();if(failed)S.site=copy;render();
        })),result(c.report));
      return;
    }
    let proposed=structuredClone(original);
    proposed.name='Example · add ECG at each visit';proposed.version=(original.version||0)+1;
    proposed.visits.forEach(v=>v.tasks.push({name:'Extra ECG',procedure:'ECG',minutes:30}));
    proposed.source='Fictional exercise derived from the current visit template';
    const title=h('h2',{},proposed.name),out=h('div'),fields=h('div',{class:'fields20'});
    const input=(label,type,value,props={})=>{
      const el=h('input',{'aria-label':label,type,value,...props});fields.append(field20(label,el));return el;
    };
    const today=dayIndex(S.site.today);
    const past=(t.log||[]).filter(r=>r.week<=S.site.today).reduce((n,r)=>n+r.enrolled,0);
    const remaining=['Enrolling','Start-up'].includes(t.status)&&dayIndex(t.enroll_end)>today?Math.max(0,t.target-past):0;
    const additional=input('Additional enrollments','number',remaining,{min:0,max:remaining,step:1});
    const date=input('Effective date','date',dayText(today+21),{min:dayText(today+1),max:dayText(today+365)});
    const consent=input('Re-consent activity (min)','number',60,{min:0,max:240,step:30});
    const minutes=input('Retraining each (min)','number',60,{min:0,max:480,step:30});
    const low=input('Low hourly rate','number','',{min:0,max:100000,step:.01});
    const high=input('High hourly rate','number','',{min:0,max:100000,step:.01});
    const currency=input('Currency code','text','',{maxlength:3});
    const basis=input('Rate source or assumption','text','',{maxlength:150});
    const people=S.site.staff.map(p=>[p,h('input',{type:'checkbox',checked:[t.investigator,t.coordinator].includes(p.id)})]);
    const team=h('div',{class:'row'},people.map(([p,b])=>h('label',{},b,' '+p.name+' · '+p.role)));
    const clear=()=>out.replaceChildren();
    fields.oninput=team.oninput=clear;
    const upload=h('details',{},h('summary',{},'Import a replacement schedule'),protocolPage({...t,protocol:original,scheduleVersions:[original]},p=>{
      proposed=p;title.textContent=p.name;upload.open=false;clear();title.scrollIntoView();
    }));
    upload.ontoggle=()=>{if(upload.open)clear()};
    function preview(){
      clear();
      const selected=people.filter(x=>x[1].checked).map(x=>x[0].id);
      const price=!!(low.value||high.value||currency.value||basis.value);
      if([additional,date,consent,minutes].some(x=>!x.value||!x.checkValidity())||(+minutes.value&&!selected.length))return out.append('Check the enrollment level, effective date, half-hour blocks and staff selection.');
      if(price&&(!low.value||!high.value||!low.checkValidity()||!high.checkValidity()||+high.value<+low.value||!/^[A-Za-z]{3}$/.test(currency.value)||!basis.value.trim()))return out.append('Supply both ordered rates, currency and rate source, or clear all four fields.');
      const c={planTarget:past+(+additional.value),date:date.value,original,protocol:proposed,team:+minutes.value?selected:[],minutes:+minutes.value,consent:+consent.value,
        low:price?+low.value:null,high:price?+high.value:null,currency:currency.value.toUpperCase(),basis:basis.value.trim()};
      try{c.report=report21(t,c)}catch(e){return out.append(e.message)}
      const sign=h('input',{type:'checkbox'});
      out.append(result(c.report),panel(h('label',{},sign,' I reviewed the projected cohort, visit changes and outstanding conflicts.'),
        action('Save implementation plan',async()=>{
          if(!sign.checked)return toast('Review the plan first');
          if(t.transition)return;
          t.transition=structuredClone({...c,saved:new Date().toISOString(),library:Ops.library(S.site)});
          await save();if(failed)delete t.transition;render();
        },true)));
      out.scrollIntoView({block:'start'});
    }
    body.replaceChildren(panel(kicker('Current · '+original.name),title,upload),
      panel(h('h2',{},'Plan the transition'),h('p',{},'Prior nominal visits keep the old schedule. Remaining visits use the revision. Weekly counts stand in for individual histories. No past records are rewritten.'),
        line('Enrollment scenario',past+' recorded · target '+t.target+' · test 0 to '+remaining+' additional. The calendar uses your selection. The study target stays unchanged.'),
        fields,h('p',{},'Set either activity to zero to omit it. Re-consent uses the Consent procedure before the first revised visit for continuing participants. Retraining uses the preceding 14 days. Select attendees below.'),
        team,h('p',{},'Rates are optional blended site labour assumptions. Leave blank for hours only.'),action('Preview implementation',preview,true)),out);
  }
  picker.onchange=load;load();
  return h('div',{class:'v20'},kicker('Fictional planning only'),h('h1',{},'Implement an amendment'),panel(picker),body);
}

