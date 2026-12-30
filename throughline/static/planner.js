'use strict';
// Forecast and lab share Lab.visit, Lab.bounds and the atomic Lab.calendar.
// Forecast holds the demand fixed even if a proposed visit cannot be placed.
function datedRun(r,target,settings={},detail=false){
  const offsets=r.protocol?.visits.map(v=>v.day)||settings.offsets;
  const data=calendarInputs(r,target,S.site.today,1-SFR(),{...settings,offsets,startupWeeks:Ops.policy(S.site).startup});
  if(!data)return null;
  const begin=dayIndex(data.weeks[0].date),todayOffset=dayIndex(S.site.today)-begin;
  const lastWindow=r.protocol?.visits.at(-1)?.late??3;
  for(let i=0;i<Math.ceil(lastWindow/7);i++){
    if(data.weeks.length===260){data.truncated=true;break;}
    data.weeks.push({date:dayText(begin+7*data.weeks.length),phase:'Follow-up',enrolled:0});
  }
  const horizon=data.weeks.length*7;
  const daysOff=new Set();
  for(const [i,w] of data.weeks.entries()){
    w.absent=w.date===settings.week?settings.away:null;
    if(w.absent)daysOff.add(w.absent+'@'+i);
    Object.assign(w,{visits:0,screened:0,before:0,after:0,added:0,byKind:{},appointments:[]});
  }
  const book=Lab.calendar(S.site.staff,S.site.facilities||{},daysOff,S.site);
  const lib=Ops.library(S.site);
  const spans=[];
  let officeMissed=0;
  for(const w of data.weeks){w.office=[];w.deskHours=0;w.deskMiss=0;w.clinicHours=0;}
  function office(t,first,span,isNew){
    const open=Math.max(0,Math.floor(first/7));
    const close=Math.max(0,Math.ceil((first+span)/7));
    const original=t.protocol?.visits.at(-1)?.day??t.visitOffsets?.at(-1)??((t.treatment_months||12)*30.4375);
    // Preserve the existing administrative tail when only activities change.
    const last=t.transition?Math.max(0,original+t.transition.protocol.visits.at(-1).day-t.transition.original.visits.at(-1).day):original;
    const end=Math.min(data.weeks.length,Math.ceil((first+span+last+1)/7));
    for(let i=0;i<end;i++){
      const w=data.weeks[i];
      for(const [name,roles,min] of Ops.officeTasks(S.site,t,i,open,close,end)){
        const row=book.office(i,roles,min,todayOffset);
        if(detail)w.office.push({trial:t.id,study:t.name,name,isNew,...row});
        w.deskHours+=row.hours;
        w.deskMiss+=row.missing;
        w.after+=row.missing;
        if(isNew){w.added+=row.hours;officeMissed+=row.missing;}else w.before+=row.missing;
        if(row.missing)w.byKind[name]=(w.byKind[name]||0)+row.missing;
      }
    }
  }
  const date=n=>dayText(begin+n);
  const plans=Lab.templates({...S.site,trials:[...S.site.trials,{...r,target,visitOffsets:data.offsets,status:'Enrolling'}]});
  const proposed=plans.pop();
  proposed.offsets=data.offsets;
  const existing=[],extra=[],actions=[];
  for(const p of plans){
    const t=S.site.trials.find(x=>x.id===p.id);
    p.change=t.transition;
    if(!p.change)continue;
    const cutoff=dayIndex(p.change.date)-begin;
    for(const id of p.change.team){
      const staff=S.site.staff.find(s=>s.id===id);
      let left=p.change.minutes;
      for(let i=Math.floor((cutoff-1)/7);i>=0&&left&&i*7+6>=Math.max(todayOffset,cutoff-14);i--){
        const w=data.weeks[i];if(!w)continue;
        const row=book.office(i,[staff?.role],left,Math.max(todayOffset,cutoff-14),id,cutoff-1);
        left=row.missing*60;
        const missing=i===Math.floor(Math.max(todayOffset,cutoff-14)/7)?row.missing:0;
        const hours=row.hours-row.missing+missing;
        if(detail&&hours)w.office.push({trial:t.id,study:t.name,name:'Retraining · '+(staff?.name||id),blocks:row.blocks,missing,hours});
        w.deskHours+=hours;w.before+=missing;w.after+=missing;w.deskMiss+=missing;
        if(missing)w.byKind.Retraining=(w.byKind.Retraining||0)+missing;
      }
      if(cutoff>todayOffset&&cutoff<=horizon)actions.push({trial:p.id,study:t.name,task:'Retraining',id:staff?.name||id,missing:left/60});
    }
  }
  function add(jobs,p,id,index,anchor,prior=''){
    const spec=Lab.visit(p,index);
    const nominal=anchor+spec.day;
    if(nominal>=horizon||nominal+spec.late<todayOffset&&jobs===existing)return;
    const b=Lab.bounds(spec,nominal,Math.max(todayOffset,index<0?0:anchor));
    if(index<0)b.latest=Math.min(b.latest,anchor-1);
    if(p.floor!=null)b.earliest=Math.max(b.earliest,p.floor);
    if(p.ceiling!=null)b.latest=Math.min(b.latest,p.ceiling);
    jobs.push({anchor,trial:p.id,...b,id,index,spec,study:p.name,prior});
  }
  function cohort(jobs,p,key,n,first,span,withScreen){
    if(!n)return;
    if(n>500||n*p.offsets.length>30000){data.truncated=true;return}
    for(let i=0;i<n;i++){
      const anchor=first+Math.floor((i+.5)*span/n),id=key+'-'+(i+1);
      const cut=p.change?dayIndex(p.change.date)-begin:Infinity;
      const next=p.change?{...p,protocol:p.change.protocol,floor:cut}:null;
      if(withScreen){
        const screens=Math.ceil((i+1)/(1-SFR()))-Math.ceil(i/(1-SFR()));
        if(screens>5000||jobs.length+screens>40000){data.truncated=true;return;}
        for(let k=0;k<screens;k++){
          const screen=next&&anchor+Lab.visit(p,-1).day>=cut?next:{...p,ceiling:cut-1};
          add(jobs,screen,k?id+'-F'+k:id,-1,anchor);
        }
      }
      if(!next){for(let j=0;j<p.offsets.length;j++)add(jobs,p,id,j,anchor);continue;}
      const prior=new Set();
      for(let j=0;j<p.offsets.length;j++)if(anchor+p.offsets[j]<cut){
        const label=Lab.visit(p,j).label.toLowerCase();
        if(next.protocol.visits.filter(v=>v.label.toLowerCase()===label).length===1&&p.offsets.filter((_,k)=>Lab.visit(p,k).label.toLowerCase()===label).length===1)prior.add(label);
        add(jobs,{...p,ceiling:cut-1},id,j,anchor);
      }
      const future=next.protocol.visits.map((v,j)=>({v,j})).filter(({v})=>anchor+v.day>=cut&&!prior.has(v.label.toLowerCase()));
      if((anchor<cut||withScreen&&anchor+Lab.visit(p,-1).day<cut)&&future.length&&cut<horizon&&anchor+future[0].v.day<horizon){
        const due=anchor+future[0].v.day;
        actions.push({trial:p.id,study:p.name,task:'Transition',id,due:date(due)});
        if(p.change.consent&&due>=todayOffset){
          const spec={label:'Re-consent',tasks:[{name:'Re-consent',procedure:'Consent',minutes:p.change.consent}]};
          jobs.push({anchor,trial:p.id,earliest:Math.max(todayOffset,cut),latest:due-1,nominal:Math.max(todayOffset,cut),id,index:-2,spec,study:p.name});
        }
      }
      for(const {j} of future)add(jobs,next,id,j,anchor);

    }
  }
  for(const p of plans){
    const t=S.site.trials.find(x=>x.id===p.id);
    const actualStart=dayIndex(t.start)-begin;
    spans.push([t,actualStart,dayIndex(t.enroll_end)-begin-actualStart,false]);
    let past=0;
    for(const row of t.log||[]){
      if(row.week>S.site.today||!row.enrolled)continue;
      past+=row.enrolled;
      cohort(existing,p,p.id+'-'+row.week,row.enrolled,dayIndex(row.week)-begin,0,false);
    }
    const first=Math.max(todayOffset,dayIndex(t.start)-begin),span=dayIndex(t.enroll_end)-begin-first;
    if(span>0&&['Start-up','Enrolling'].includes(t.status))cohort(existing,p,p.id+'-projected',Math.max(0,(t.transition?.planTarget??t.target)-past),first,span,true);
  }
  cohort(extra,proposed,'New',target,dayIndex(data.start)-begin,Math.max(1,Math.round(r.months*30.4375)),true);
  let missed=0;
  function assign(jobs,isNew){
    const previous=new Map(),blocked=new Set();
    jobs.sort((a,b)=>a.nominal-b.nominal||Number(b.index===-2)-Number(a.index===-2)||a.latest-b.latest);
    for(const j of jobs){
      const {id,study,spec,index}=j;
      const first=Math.max(j.earliest,(previous.get(id)??-1)+1);
      let at=Math.max(todayOffset,j.nominal),slot=null,reason='Visit dependency or elapsed window';
      if(blocked.has(id))reason='Re-consent outstanding';
      for(let d=first;!blocked.has(id)&&d<=j.latest&&d<horizon;d++){
        const attempt=book(d,spec.tasks);
        if(!attempt.reason){slot=attempt;at=d;break;}
        if(attempt.reason!=='Weekend'||reason==='Visit dependency or elapsed window')reason=attempt.reason;
      }
      if(index===-2&&!slot)blocked.add(id);
      previous.set(id,slot?at:Math.max(j.nominal,j.latest));
      const w=data.weeks[Math.floor(at/7)];
      if(!w){data.truncated=true;continue;}
      const hours=Ops.hours(spec.tasks,lib);w.clinicHours+=hours;
      if(isNew){
        w.added+=hours;
        if(index<0)w.screened++;else w.visits++;
        if(!slot)missed++;
      }
      if(!slot){
        w.after+=hours;
        if(!isNew)w.before+=hours;
        w.byKind[reason]=(w.byKind[reason]||0)+hours;
      }
      if(detail||isNew||!slot)w.appointments.push({anchor:date(j.anchor),trial:j.trial,reconsent:index===-2,id,isNew,hours,study,label:spec.label,nominal:date(j.nominal),date:slot?date(at):null,
        window:date(j.earliest)+' – '+date(j.latest),reason:slot?'':reason,parts:slot?.parts||[],tasks:spec.tasks.map(t=>t.name)});
    }
  }
  assign(existing,false);
  for(const span of spans)office(...span);
  if(target)office({...r,visitOffsets:data.offsets},dayIndex(data.start)-begin,Math.max(1,Math.round(r.months*30.4375)),true);
  assign(extra,true);
  for(const w of data.weeks)w.delta=w.after-w.before;
  const peak=data.weeks.reduce((a,b)=>b.after>a.after||b.after===a.after&&b.added>a.added?b:a);
  return {...data,actions,peak,target,missed,officeMissed,over:data.weeks.filter(w=>w.delta>0).length,settings:{...settings},version:'0.22'};
}
function appointmentDetails(w){
  return h('details',{class:'agenda19'},h('summary',{},'Proposed appointments and existing conflicts · '+w.appointments.length),
    w.appointments.map(a=>line(a.study+' · '+a.id+' · '+a.label,a.date?
      a.date+' · '+a.parts.map(p=>(9+Math.floor(p.at/2))+(p.at%2?':30 ':':00 ')+p.name+' · '+p.lead+(p.pi?' + '+p.pi:'')+(p.unit?' · '+p.unit:'')).join(' / '):
      'Unplaced · '+a.reason+' · '+a.tasks.join(' + '),a.window)));
}
