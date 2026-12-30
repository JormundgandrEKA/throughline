'use strict';
const action = (label,fn,primary=false) => h('button',{class:'btn'+(primary?' primary':''),onclick:fn},label);
const jump = (text,n,id,primary) => action(text,()=>go(n,id),primary);
const kicker = text => h('div',{class:'eyebrow'},text);
const line = (name,detail,button) => h('div',{class:'deskline'},h('div',{},h('strong',{},name),h('div',{class:'muted'},detail)),button);
const panel = (...kids) => h('section',{class:'card deskpanel'},...kids);
const metric = (value,label) => h('div',{},h('strong',{},value),h('div',{},label));
function todayView(){
  const s=S.site, active=s.trials.filter(t=>t.status!=='Closed');
  const pendingRequests=s.requests.filter(r=>!r.decision).sort((a,b)=>a.due.localeCompare(b.due));
  const rows=active.map(t=>({t,e:enrollment(t)})).sort((a,b)=>Number(b.e.label.startsWith("Behind"))-Number(a.e.label.startsWith("Behind")) || (b.e.expected-b.e.enrolled)-(a.e.expected-a.e.enrolled));
  const behind=rows.filter(x=>x.e.label.startsWith('Behind'));
  const loads=siteLoad(), r=pendingRequests[0], gap=r&&gapsOf(r).find(g=>g.kind!=='thin');
  const flags=notices();

  const future=r?datedRun(r,r.ask):null,proposed=checkPlan(future);
  return h('div',{class:'desk'},
    h('div',{class:'deskline'},h('div',{},kicker(s.id.startsWith('own-')?'Planning only · use fictional data':'Fictional site · scenario date'),h('h1',{},'Today, ',fmt(s.today))),h('div',{class:'row'},jump('Explore simulation',9),action('+ New request',newRequest,true))),
    h('section',{class:'hero'},
      h('div',{},kicker(r?'Next response · due '+fmt(r.due):'Inbox clear'),
        h('h2',{},r?r.name+' · '+r.condition:'All requests reviewed'),
        h('p',{},r?'Asked for '+r.ask+' participants in '+r.months+' months. '+(gap?'Check first — '+gap.t+'. ': '')+'Proposed work: '+proposed.split(' · ')[0]+'.': 'Check enrollment and update this week’s numbers.'),
        r?h('div',{},h('p',{},peakText(future)),h('div',{class:'row'},jump('Review feasibility →',7,r.id),jump('Read protocol',10,r.id),jump('Forecast',8,r.id))):jump('Open studies →',5)),
      h('div',{class:'metrics'},metric(pendingRequests.length,'Awaiting reply'),metric(active.length,'Active studies'),metric(behind.length,'Behind plan'),metric(r1(loads.unplaced)+' h','Existing work unplaced'))),
    h('div',{class:'deskgrid'},
      h('div',{},panel(h('h2',{},'Enrollment watch'),rows.length?rows.map(({t,e})=>line(t.name,e.enrolled+' / '+t.target+' enrolled · '+e.label,jump('Open',5,t.id))):'No active studies.'),
        panel(h('h2',{},'Request inbox'),s.requests.map(x=>line(x.name,x.decision?(x.decision.accepted?'In start-up or later':'Reply recorded'):'Due '+fmt(x.due),jump(x.decision?'View reply':'Review',7,x.id))),jump('All requests',1))),
      h('div',{},panel(h('h2',{},'Team capacity'),kicker('Typical week · booked / available'),
        loads.map(({p,used,avail})=>h('div',{class:'loadrow'},h('div',{class:'row'},p.name,h('span',{class:'spacer'}),r1(used)+' / '+r1(avail)+' h'),h('progress',{max:avail||1,value:used}))),
        jump('Open operational calendar',11),jump('Weekly sketch',3)),
        panel(h('h2',{},'Site checks'),flags.length?flags.slice(0,4).map(x=>line(x.t,x.s,action('Review',x.go||(()=>go(-1))))):'No setup warnings.',jump('Site summary',0)))));
}
function requestInputs(r){
  const {decision,replyDraft,answers,...input}=r;
  return JSON.parse(JSON.stringify(input));
}
function checkPlan(run){
  if(!run)return 'Schedule untested';
  return run.officeMissed?run.missed+' appointments and '+run.officeMissed+' office hours unplaced':run.missed?run.missed+' proposed appointments unplaced':'All proposed appointments placed';
}
function exportReply(text){
  const link=h('a',{download:'Throughline-reply.txt',href:URL.createObjectURL(new Blob([text],{type:'text/plain'}))});
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}
function reviewView(){
  const r=currentRequest();
  if(!r)return panel(h('h2',{},'Start a feasibility review'),action('Enter a request',newRequest,true));
  if(r.decision){
    const d=r.decision,b=d.basis;
    return panel(kicker('Recorded reply · '+fmt(d.date)),h('h1',{},r.name),
      b?.calendar?line('Dated plan at decision',peakText(b.calendar)):null,h('pre',{},d.reply||d.note||'Legacy decision'),
      b?h('details',{},h('summary',{},'Original assumptions and reviewed inputs'),h('pre',{},JSON.stringify(b,null,2))):null,
      h('div',{class:'row'},d.reply?action('Save reply as text',()=>exportReply(d.reply)):null,jump('Today',6)),answerBox(r,{}));
  }
  if(!S.site.id.startsWith('own-')&&ensurePools()) save();
  const f=feasibility(r), C=curveOf(r,f), info=r.criteria.filter(c=>!c.off).map(c=>({text:c.text,...rateInfo(c)}));
  const baseline=datedRun(r,r.ask), plan=checkPlan(baseline), pop=Object.hasOwn(S.site.population,r.condition);
  const warnings=[...f.gaps.map(g=>g.t),...f.thin.map(g=>g.t)];
  if(!pop)warnings.push('No site population entered for this condition');
  if(!info.length)warnings.push('No active eligibility criteria');
  if(!baseline||baseline.missed)warnings.push(plan);
  const draft=r.replyDraft||{};

  const schedule=h('p');
  const settings=r.calendar||{};
  const scenarioNote=settings.shift||settings.offsets?.length||r.protocol?'Subject to the revised schedule starting '+fmt(dayText(dayIndex(r.start)+7*(settings.shift||0)))+(r.protocol?', following the reviewed visit schedule':settings.offsets?.length?', with visits on days '+settings.offsets.join(', '):'')+'.':'';
  if(!baseline||baseline.over)warnings.push(peakText(baseline));
  if(baseline?.truncated)warnings.push('Schedule exceeds the forecast horizon');
  if(baseline&&!baseline.startup)warnings.push('No time allocated for startup');
  if(!f.low&&f.high)warnings.push('The evidence permits zero enrollments. Verify overlap before negotiating a number.');
  const pool=poolFor(r);
  const joint=pool&&info.length?poolEval(r,pool).rows:null;
  const defaultReply='Regarding '+r.name+', we are reviewing your request for '+r.ask+' participants over '+r.months+' months. '+(warnings.length?'We need to confirm operational requirements and recruitment assumptions before committing.':'Our initial weekly staffing review looks feasible. Enrollment remains subject to confirmation of the eligible population.');
  let run;
  const text=h('textarea',{rows:6,'aria-label':'Sponsor reply'},draft.text??defaultReply);
  const n=h('input',{type:'number',min:0,max:500,step:1,'aria-label':'Proposed enrollment',value:draft.n??''});
  const reason=h('input',{type:'text','aria-label':'Internal rationale',placeholder:'Assumptions or unresolved conditions',value:draft.reason||''});
  const scenario=h('p',{}), reviewed=h('input',{type:'checkbox',id:'signoff'});
  const update=()=>{
    run=n.value==='0'?null:datedRun(r,+(n.value||r.ask),settings);
    schedule.textContent=n.value==='0'?'No additional workload':peakText(run)+(run?' · '+run.over+' weeks adding conflicts':'')+' '+scenarioNote;
    scenario.textContent=n.value?+n.value===0?'Decline enrollment':checkPlan(run):'Enter an alternative to compare staffing.';};
  update();
  const capture=()=>({text:text.value,n:n.value,reason:reason.value});
  for(const field of [n,text,reason])field.oninput=()=>{reviewed.checked=false;r.replyDraft=capture();save();if(field===n)update();$('preview').textContent=reply();};
  const reply=()=>text.value.trim()+'\n\n'+(n.value===''?'Enrollment commitment pending.':+n.value===0?'We decline this opportunity.':'Conditional site proposal: '+n.value+' participants over '+r.months+' months. '+scenarioNote);
  const record=async e=>{
    if(!reviewed.checked||!text.value.trim()||!reason.value.trim()||n.value===''||!n.checkValidity())return alert('Enter a whole number from 0 to 500, a reply and internal rationale, then confirm review.');
    if(+n.value>0&&(!run||run.truncated||!pop||!info.length))return alert('Review missing population, criteria, dates or the truncated schedule before proposing a number.');
    if(+n.value>0&&document.querySelector('.checks input:not(:checked)')){
      const box=document.querySelector('.checks input:not(:checked)');
      box.closest('details').open=true;box.focus();return toast('Review the unchecked inputs and criteria first.');
    }
    if(+n.value>0&&checkPlan(run)==='Schedule untested')return alert('Review the staffing and screening inputs before proposing an enrollment number.');
    if(+n.value>0 && (run.over||run.officeMissed||+n.value>f.high||!run.startup||f.gaps.length)){
      if(!confirm('The proposal has unresolved capacity, setup or enrollment constraints. Record it as conditional with your internal rationale?'))return;
    }
    e.currentTarget.disabled=true;
    const forecast={made:S.site.today,realistic:f.realistic,low:C.loT,high:C.hiT,months:r.months,agree:AG(),screenFail:SFR(),approachPerMonth:f.byPatients/Math.max(.01,AG()*(1-SFR()))/Math.max(1,r.months)};
    const basis=structuredClone({version:'0.22',procedures:Ops.library(S.site),office:Ops.policy(S.site),request:requestInputs(r),forecast,range:f.range,calendar:run,siteRevision:S.site._revision,annualPopulation:f.year,criteria:info,requestedPlan:plan,proposedPlan:scenario.textContent,warnings,staff:S.site.staff,weeklyHours:siteLoad().map(x=>[x.p.name,x.used,x.avail]),reviewedAt:new Date().toISOString()});
    r.decision={date:S.site.today,promise:+n.value,note:reason.value,reply:reply(),basis,verdict:+n.value?'Conditional':'Declined'};
    await save();if(failed)delete r.decision; render();
  };
  return h('div',{class:'desk'},h('div',{class:'deskline'},h('div',{},kicker('Site feasibility · due '+fmt(r.due)),h('h1',{},r.name+' · '+r.condition)),jump('Request details',1,r.id)),
    h('div',{class:'hero'},h('div',{},kicker('Requested schedule'),h('h2',{},plan.split(' · ')[0]),h('p',{},'Dated appointments · existing studies booked first.')),h('div',{class:'metrics'},metric(r.ask,'Requested'),metric(r.months,'Months'),metric(pop&&info.length?compactRange(f.low,f.high):'—','Recruitment range'),metric(warnings.length,'Review flags'))),
    h('div',{class:'deskgrid'},h('div',{},
      panel(line(r.protocol?'Protocol · '+r.protocol.name:'Inferred visits',r.protocol?'Reviewed schedule, revision '+r.protocol.version:'Check the source before relying on visit timing.',jump('Protocol table',10,r.id)),h('h2',{},'Dated workload'),schedule,jump('Compare dated scenarios',8,r.id,true)),
      panel(h('h2',{},'What needs checking'),warnings.length?warnings.map(t=>line(t,'Review before committing')):'No setup conflicts detected.',jump('Check dated workload',8,r.id)),
      panel(h('h2',{},'Recruitment assumptions'),rangeSummary(f),evidencePanel(r,f),rehearsal(),
        joint?h('p',{},'Fictional list, all active rules together · '+joint.filter(x=>x.cat==='fits').length+' pass, '+joint.filter(x=>x.cat==='maybe').length+' unresolved, '+joint.filter(x=>x.cat==='out').length+' fail. Other conditions excluded.'):null,
        h('details',{},h('summary',{},info.length+' active criteria and sources'),info.map(i=>line(i.text,pct(i.rate)+' · '+i.label))),
        r.sourceText?h('details',{},h('summary',{},'Pasted source'),h('pre',{},r.sourceText)):null,
        h('div',{class:'row'},jump('Check pool',2,r.id),jump('Explore estimates',4,r.id)))),
      panel(h('h2',{},'Draft sponsor response'),action('Review evidence ↓',()=>{const evidence=document.querySelector('.checks');evidence.open=true;evidence.scrollIntoView({block:'start'});}),h('label',{},'Proposed enrollment · 0 to decline',n),scenario,
        h('label',{},'Sponsor reply',text),h('p',{class:'muted'},'The enrollment line is appended automatically. Nothing is sent.'),
        h('label',{},'Internal rationale · stays here',reason),
        h('label',{},reviewed,' I checked the request, assumptions and staffing.'),
        h('details',{},h('summary',{},'Preview exact reply'),h('pre',{id:'preview'},reply())),
        h('div',{class:'row'},action('Save draft as text',()=>exportReply(reply())),action('Record reply',record,true)))));
}
