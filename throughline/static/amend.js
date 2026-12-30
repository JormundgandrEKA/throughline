'use strict';
function protocolVisits(p){
  return [p.screen||Lab.visit({window:3},-1),...p.visits];
}
function scheduleChanges(before,after,lib){
  const old=protocolVisits(before),next=protocolVisits(after),changes=[];
  const hours=v=>Ops.hours(v.tasks,lib);
  const text=v=>v?v.label+' · day '+v.day+' (−'+v.early+'/+'+v.late+') · '+v.tasks.map(t=>t.name+' ['+t.procedure+', '+t.minutes+' min]').join(' → '):'—';
  const pairs=new Map(),used=new Set();
  for(const match of [(a,b)=>a.day===b.day,(a,b)=>a.label.toLowerCase()===b.label.toLowerCase()]){
    for(const a of old){
      if(pairs.has(a))continue;
      const options=next.filter(b=>!used.has(b)&&match(a,b));
      if(options.length===1){pairs.set(a,options[0]);used.add(options[0]);}
    }
  }
  for(const a of old){
    const b=pairs.get(a);
    if(text(a)!==text(b))changes.push({kind:b?'Revised':'Removed',before:text(a),after:text(b),hours:(b?hours(b):0)-hours(a)});
  }
  for(const b of next)if(!used.has(b))changes.push({kind:'Added',before:'—',after:text(b),hours:hours(b)});
  return changes;
}
const signedHours=n=>(n>0?'+':'')+r1(n)+' h';
async function showImpact(container,r,before,after){
  const lib=Ops.library(S.site),changes=scheduleChanges(before,after,lib);
  const requirements=p=>new Set(protocolVisits(p).flatMap(v=>v.tasks.flatMap(t=>{
    const item=lib[t.procedure];
    return [item.cert&&'Training · '+item.cert,item.facility&&'Facility · '+item.facility,item.role&&'Staff · '+item.role].filter(Boolean);
  })));
  const a=requirements(before),b=requirements(after),added=[...b].filter(k=>!a.has(k));
  const total=p=>protocolVisits(p).reduce((n,v)=>n+Ops.hours(v.tasks,lib),0);
  const target=r.decision?.promise||r.ask;
  const run=p=>datedRun({...r,protocol:p},target,{},true);
  const old=r.decision?.accepted?null:run(before),next=old?run(after):null;
  const sum=d=>d.weeks.reduce((s,w)=>s+w.added,0);
  const eligibility=h('div',{},'Comparing local eligibility excerpts…');
  const compare=old&&next&&!old.truncated&&!next.truncated;
  let rows=[];
  if(compare){
    const weeks=new Set([...old.weeks,...next.weeks].map(w=>w.date));
    rows=[...weeks].map((date,i)=>{
      const from=old.weeks[i],to=next.weeks[i];
      return {date,delta:(to?.added||0)-(from?.added||0),miss:(to?.delta||0)-(from?.delta||0)};
    }).filter(x=>x.delta||x.miss);
  }
  const scale=compare?panel(h('h2',{},'Site impact · '+target+' planned enrollments'),
    line('Total proposed staff hours',sum(old)+' → '+sum(next),signedHours(sum(next)-sum(old))),
    line('Unplaced appointments',old.missed+' → '+next.missed),
    line('Unplaced office hours',old.officeMissed+' → '+next.officeMissed),
    line('Weeks with additional conflicts',old.over+' → '+next.over),
    h('details',{},h('summary',{},rows.length+' weeks with a change in demand or unplaced hours'),rows.map(x=>line(fmt(x.date),'Requested '+signedHours(x.delta),'Unplaced '+signedHours(x.miss))))):panel('No comparable prospective forecast. This study is accepted or a schedule is unavailable or truncated. The per-course comparison remains available.');
  const exportButton=action('Export comparison',()=>{const closed=[...container.querySelectorAll('details:not([open])')];
    closed.forEach(x=>x.open=true);
    const report=container.innerText.replace(/Export comparison\s*$/,'');
    closed.forEach(x=>x.open=false);
    const blob=new Blob([report],{type:'text/plain;charset=utf-8'});const url=URL.createObjectURL(blob);h('a',{href:url,download:'Throughline-impact.txt'}).click();setTimeout(()=>URL.revokeObjectURL(url),3000)});
  container.replaceChildren(h('section',{class:'hero'},h('div',{},kicker('Revision '+before.version+' → '+after.version+' · '+r.name),h('h2',{},before.name+' → '+after.name),h('p',{},'Both versions use the current site library and the same original start date. No changes to the enrollment target.')),
    h('div',{class:'metrics'},metric(signedHours(total(after)-total(before)),'Per complete course'),metric(changes.length,'Visit changes'),metric(added.length,'New requirements'),metric(compare?signedHours(sum(next)-sum(old)):'—','Site demand change'))),
    scale,panel(h('h2',{},'Schedule changes'),h('p',{class:'muted'},'Paired by exact day, then unique label. Check the proposed matches. Standard screening is included if absent.'),
       changes.length?changes.map(c=>line(c.kind+' · '+signedHours(c.hours),h('div',{},'Before · '+c.before,h('br'),'After · '+c.after))):'No mapped visit changes.',
       line('New requirements',added.join(' / ')||'None identified'),
       line('Previously required only',[...a].filter(k=>!b.has(k)).join(' / ')||'None identified')),
    panel(h('h2',{},'Eligibility · amendment comparison'),eligibility,h('p',{class:'muted'},'Rule-based suggestions for human review. Eligibility differences do not change the enrollment or schedule assumptions.')),
    exportButton);
  try{
    const data=await api('/api/amend',{before:before.eligibility||'',after:after.eligibility||''});
    eligibility.replaceChildren(!data.available?'No paired eligibility excerpts. Supply both sections to compare criteria.':!data.changes.length?'No detected changes.':h('div',{},data.changes.map(c=>line((c.kind==='reworded'?'Possible rewording':c.kind)+' · '+[c.oldSection,c.newSection].filter(Boolean).join(' → '),
      h('div',{},c.before||'—',h('br'),'→ '+(c.after||'—'),h('br'),c.details.join(' · '))))));
  }catch(e){eligibility.textContent=e.message;}
}
function amendPage(){
  const requests=S.site.requests.filter(r=>r.scheduleVersions?.length);
  if(!requests.length)return panel(h('h2',{},'Compare protocol revisions'),h('p',{},'Read and confirm a first schedule, then use Try example amendment or import a second version.'),jump('Open Protocol',10,null,true));
  const request=pick20(requests.map(r=>[r.id,r.name]),S.request,'Study to compare'),fields=h('div'),out=h('div');
  function select(){
    const r=requests.find(q=>q.id===request.value);S.request=r.id;
    const history=r.scheduleVersions;
    if(history.length<2){fields.replaceChildren(h('p',{},'One reviewed revision. Import another version or preview the example amendment in Protocol.'),jump('Open Protocol',10,r.id));out.replaceChildren();return;}
    const choices=history.map((p,i)=>[String(i),'v'+p.version+' · '+p.name]);
    const a=pick20(choices,String(history.length-2),'Earlier revision'),b=pick20(choices,String(history.length-1),'Later revision');
    const compare=()=>{if(+a.value>=+b.value)return out.replaceChildren('Select an earlier version on the left.');showImpact(out,r,history[+a.value],history[+b.value]);};
    a.onchange=b.onchange=compare;
    fields.replaceChildren(h('div',{class:'row'},a,'→',b,jump('Protocol',10,r.id)));compare();
  }
  request.onchange=select;select();
  return h('div',{class:'v20'},kicker('Independent review · fictional data'),h('h1',{},'Amendment impact'),panel(request,fields),out);
}
