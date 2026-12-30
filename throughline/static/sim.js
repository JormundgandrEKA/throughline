'use strict';
// Every random draw is keyed to its event. Moving a visit cannot change a later referral.
const Lab = (()=>{
  const weekdays=['Mon','Tue','Wed','Thu','Fri'];
  function draw(seed,...keys){
    let x=2166136261;
    for(const c of [seed,...keys].join('|')) x=Math.imul(x^c.charCodeAt(0),16777619);
    x=Math.imul(x^(x>>>16),0x7feb352d); x=Math.imul(x^(x>>>15),0x846ca68b);
    return ((x^(x>>>16))>>>0)/4294967296;
  }
  function templates(site){
    return site.trials.filter(t=>t.status!=='Closed').map((t,i)=>{
      const months=t.treatment_months||12;
      const offsets=t.visitOffsets?.length?t.visitOffsets:Array.from({length:Math.min(52,Math.max(1,Math.ceil(months*t.visits_per_month)))},(_,k)=>Math.round(k*30.44/Math.max(.01,t.visits_per_month)));
      const needs=t.needs?.certs||[];
      const procedure=['Chemo infusion','Spirometry','ECG','Phlebotomy'].find(k=>needs.includes(k))||
        (i===0&&site.facilities?.['Infusion chairs']&&site.staff.some(p=>p.certs?.includes('Chemo infusion'))?'Chemo infusion':
          i===0&&site.facilities?.['Spirometry lab']?'Spirometry':i%2?'Phlebotomy':'Routine');
      return {id:t.id,name:t.name,target:t.target,open:i*3,startup_hours:t.startup_hours,procedure,protocol:t.protocol,offsets:t.protocol?.visits.map(v=>v.day)||offsets,window:3,
        minutes:Math.max(30,Math.min(240,30*Math.ceil((t.coord_hours_per_visit||1)*1.2)))};
    });
  }
  function visit(p,idx){
    const stored=idx<0?p.protocol?.screen:p.protocol?.visits[idx];
    if(stored)return stored;
    const procedure=idx<0?'Consent':p.procedure;
    return {label:idx<0?'Screen':'Day '+p.offsets[idx],day:idx<0?-7:p.offsets[idx],early:p.window,late:p.window,
      tasks:[{name:procedure,procedure,minutes:idx<0?60:Math.max(procedure==='Chemo infusion'?120:30,p.minutes)}]};
  }
  function bounds(spec,nominal,after){
    return {nominal,earliest:Math.max(after,nominal-spec.early),latest:nominal+spec.late};
  }
  const Engine=typeof module!=='undefined'?require('./operations.js'):Ops;
  const calendar=Engine.calendar;
  function simulate(site,cfg={},weeks=78){
    const seed=cfg.seed??18,rand=(...k)=>draw(seed,...k);
    const plans=cfg.plans||templates(site),events=[],pending=[],away=new Set();
    const volume=cfg.volume??1,loss=cfg.loss??.09;
    const emit=(day,study,id,type,detail={})=>events.push({day,study,id,type,...detail});
    for(let w=0;w<weeks;w++){
      for(const p of site.staff)if(cfg.onLeave?.(p,w)||rand('leave',p.id,w)<.035||cfg.absent===p.id&&cfg.week===w){
        away.add(p.id+'@'+w);emit(w*7,'Site',p.id,'Leave',{name:p.name});
      }
    }
    const book=calendar(site.staff,site.facilities||{},away,site);
    const counts=new Map(plans.map(p=>[p.id,0]));
    const demand=.6+rand('site')*.9;
    const schedule=(p,id,day,idx,base,after)=>{
      const nominal=idx<0?day:base+p.offsets[idx];
      pending.push({p,id,idx,base,...bounds(visit(p,idx),nominal,after)});
    };
    const later=new Map();
    const enqueue=(day,fn)=>{if(!later.has(day))later.set(day,[]);later.get(day).push(fn)};
    for(let day=0;day<weeks*7;day++){
      const w=Math.floor(day/7);
      if(day%7===0)for(const p of plans){
        const close=counts.get(p.id)>=p.target?w:weeks;
        for(const [label,roles,minutes] of Engine.officeTasks(site,p,w,p.open,close,weeks)){
          const work=book.office(w,roles,minutes);
          for(const part of work.blocks)emit(part.day,p.name,'Office',label,{officeBlock:part,reason:part.lead+' · '+Engine.time(part.at)+' · '+part.slots/2+' h'});
          if(work.missing)emit(day,p.name,'Office','Office conflict',{reason:label+' · '+work.missing+' h unplaced'});
        }
      }
      if(day%7===0)for(const [i,p] of plans.entries()){
        if(w<p.open||counts.get(p.id)>=p.target)continue;
        const rate=(cfg.intake?.(p,w)??1)*volume*demand*(.5+rand(p.id,'demand'))*(1+.25*Math.sin(w/6));
        const n=Math.floor(rate+rand(p.id,w,'round'));
        for(let j=0;j<n;j++){
          const id='S'+(i+1)+'-'+(w+1)+'-'+(j+1);
          emit(day,p.name,id,'Referral');
          if(rand(id,'dup')<.13)emit(day,p.name,id,'Repeat referral');
          const lag=rand(id,'delay')<.25?14:1;
          if(lag===14)emit(day,p.name,id,'Awaiting records');
          enqueue(day+lag,()=>{
            if(rand(id,'agree')>.38+.36*rand(p.id,'consent'))return emit(day+lag,p.name,id,'Declined');
            emit(day+lag,p.name,id,'Agreed');
            schedule(p,id,day+lag+2,-1,0,day+lag+1);
          });
        }
      }
      for(const fn of later.get(day)||[])fn();
      pending.sort((a,b)=>a.latest-b.latest||b.idx-a.idx);
      const queue=pending.splice(0);
      for(const v of queue){
        const {p,id,idx,nominal,earliest,latest}=v;
        if(day<earliest){pending.push(v);continue;}
        if(idx<0&&counts.get(p.id)>=p.target){emit(day,p.name,id,'Study full');continue;}
        const spec=visit(p,idx),procedure=spec.tasks.map(t=>t.name).join(' + ');
        const meta={visit:idx<0?'Screen':spec.label,nominal,earliest,latest,procedure};
        const missing=day%7<5&&rand(id,idx,day,'cancel')<.08;
        const slot=day>latest?{reason:'Previous visit dependency'}:missing?{reason:'Cancelled'}:book(day,spec.tasks);
        if(slot.reason){
          if(slot.reason!=='Weekend')v.reason=slot.reason;
          if(missing)emit(day,p.name,id,'Cancelled',meta);
          if(day<latest)pending.push(v);
          else {emit(day,p.name,id,'Window missed',{...meta,reason:v.reason||slot.reason}); if(idx>=0&&idx+1<p.offsets.length)schedule(p,id,day,idx+1,v.base,day+1);}
          continue;
        }
        emit(day,p.name,id,idx<0?'Screened':'Visit',{...meta,...slot});
        if(idx<0){
          if(rand(id,'fail')<.18+.32*rand(p.id,'strict')){emit(day,p.name,id,'Screen failure');continue;}
          counts.set(p.id,counts.get(p.id)+1);
          emit(day,p.name,id,'Enrolled');
          const anchor=day+(p.protocol?Math.max(1,-visit(p,-1).day):1);
          schedule(p,id,anchor,0,anchor,anchor);
        }else if(idx+1===p.offsets.length)emit(day,p.name,id,'Completed');
        else if(rand(id,idx,'exit')<1-Math.pow(1-loss,1/(p.offsets.length-1)))emit(day,p.name,id,'Withdrew');
        else schedule(p,id,day,idx+1,v.base,day+1);
      }
    }
    events.sort((a,b)=>a.day-b.day);
    return events;
  }
  function summary(events,from,to){
    const result={};
    for(const e of events)if(e.day>=from*7&&e.day<to*7)result[e.type]=(result[e.type]||0)+1;
    return result;
  }
  function features(events,cut,plans){
    const scope=events.filter(e=>e.day<cut*7);
    const count=(n,key)=>summary(scope,cut-n,cut)[key]||0;
    const left=plans.reduce((s,p)=>s+p.target,0)-scope.filter(e=>e.type==='Enrolled').length;
    return [1,count(8,'Enrolled'),count(16,'Enrolled')/2,count(8,'Referral')/5,count(8,'Screened')/3,count(8,'Window missed')/5,Math.min(30,left)/10,count(2,'Agreed')];
  }
  function predict(x,weights){return Math.max(0,x.reduce((n,v,i)=>n+v*weights[i],0))}
  return {draw,simulate,templates,calendar,visit,bounds,summary,features,predict};
})();
if(typeof module!=='undefined')module.exports=Lab;

