'use strict';
function evidencePanel(r,f){
  const fields={ask:'Requested enrollment',months:'Recruitment months',condition:'Indication',start:'First enrollment',visits_per_month:'Visits per month',treatment_months:'Follow-up months',coord_hours_per_visit:'Coordinator hours per visit',pi_hours_per_visit:'Investigator hours per visit',startup_hours:'Startup hours'};
  const review=r.evidenceReview||{};
  const controls=[];
  function item(key,title,detail,value){
    const token=JSON.stringify(value);
    const box=h('input',{type:'checkbox',checked:review[key]===token,'aria-label':'Reviewed '+title});
    controls.push(box);
    box.onchange=()=>{
      r.evidenceReview??={};
      if(box.checked)r.evidenceReview[key]=token;else delete r.evidenceReview[key];
      save();progress();
      const final=$('signoff');if(final)final.checked=false;
    };
    return h('label',{class:'evidence'},box,h('span',{},h('strong',{},title),h('small',{},detail)));
  }
  const fieldsUI=Object.entries(fields).map(([key,label])=>{
    const source=r.fieldEvidence?.[key],v=r[key]??(key==='treatment_months'?12:null);
    const note=source?(String(source.value)!==String(v)?'Edited · originally '+source.value+' · ':'Extracted · ')+source.from:
      r[key]==null?'Model default · verify duration':r.sourceText?'Entered or prefilled · check against source':'Fictional site input · no source excerpt';
    return item(key,label+' · '+(v??'Unknown'),note,[v,note]);
  });
  const criteria=f.range.counts.map((c,i)=>{
    const wording=c.limits.length?c.limits.join(', '):'No numeric interpretation';
    const detail=[wording,c.source+(c.assumption===null?'':' · '+pct(c.assumption)),f.range.listN?
      c.pass+' pass / '+c.fail+' fail / '+c.unknown+' unknown on list':'No matching list',
      r.sourceText?(r.sourceText.includes(c.text)?'Exact text in source':'Check wording against source'):'Fictional criterion'].join(' · ');
    return item('criterion'+i,c.direction+' · '+c.text,detail,c);
  });
  const title=h('summary');
  function progress(){title.textContent='Evidence review · '+controls.filter(b=>b.checked).length+' / '+controls.length+' checked';}
  progress();
  return h('details',{class:'checks'},title,h('p',{},'Check each interpretation against the source. A tick records your review, never a patient eligibility decision. Review marks stay local.'),
    r.sourceText?h('details',{},h('summary',{},'Original pasted text'),h('pre',{},r.sourceText)):null,
    kicker('Request inputs'),fieldsUI,kicker('Eligibility · rule reader'),criteria);
}
function rangeSummary(f){
  const a=f.range;
  const narrow=a.steps.reduce((best,t,i)=>{
    const shrink=(i?a.steps[i-1].hi:1)-t.hi;
    return !best||shrink>best.shrink?{shrink,t}:best;
  },null);
  const next=a.counts.filter(c=>c.assumption!==null).sort((x,y)=>x.assumption-y.assumption)[0];
  return h('div',{},next?line('First count to verify',next.text+' · '+pct(next.assumption)+' assumed to pass. Ask for a count among people already meeting the other rules.'):null,
    narrow?.shrink>0?line('Largest drop in the upper bound',narrow.t.text+' · '+pct(narrow.shrink)+' of the starting population, in this rule order.'):null,h('p',{},a.pop+' estimated unique people over the enrollment window. '+a.grouped+' of '+a.counts.length+' rules evaluated jointly on '+a.listN+' matching fictional records.'),
    h('p',{},'Possible overlap · '+pct(a.bounds[0])+' to '+pct(a.bounds[1])+'. Consent '+pct(a.consent)+', later screening pass '+pct(a.screenPass)+', competition divisor '+r1(1+a.competition)+'.'),
    h('p',{class:'muted'},'Assumes the list represents the site and remaining rates apply to the same population. Unknowns stay unresolved. The range holds rates fixed and excludes sampling error. Other charts use its midpoint for illustration.'),
    h('details',{},h('summary',{},'How the range changes by rule'),a.steps.map(t=>line(t.text,t.source,compactRange(Math.floor(t.lo*a.pop+1e-8),Math.ceil(t.hi*a.pop-1e-8))))));
}
function peakText(run){
  return !run?'Forecast unavailable · check dates and screening assumptions':
    'Week of '+fmt(run.peak.date)+' · '+run.peak.after+' h unplaced vs '+run.peak.before+' h without this request'+(run.truncated?' · partial horizon':'');
}
function forecastPage(){
  const r=currentRequest();
  if(!r)return panel(h('h2',{},'Choose a request to forecast'),jump('Open requests',1));
  if(r.decision)return panel(h('h2',{},'This decision is recorded'),jump('View saved forecast',7,r.id),jump('Choose another request',1));
  const saved=r.calendar||{}, field=(label,el)=>h('label',{},label,el);
  const num=(label,v,min,max)=>h('input',{'aria-label':label,type:'number',min,max,step:1,value:v});
  const n=num('Participants',saved.target??r.ask,1,500);
  const shift=num('Start delay',saved.shift||0,0,52);
  const offsets=h('input',{type:'text',value:saved.offsets?.join(', ')||'',placeholder:'Automatic, or 0, 7, 28, 56'});
  if(r.protocol){offsets.value=r.protocol.visits.map(v=>v.day).join(', ');offsets.disabled=true;}
  const away=h('select',{},h('option',{value:''},'Nobody'),S.site.staff.map(p=>h('option',{value:p.id,selected:saved.away===p.id},p.name)));
  const date=h('input',{type:'date',value:saved.week||''});
  const result=h('div');
  const message=h('p',{role:'status',class:'muted'});
  const base=datedRun(r,r.ask);
  let shown;
  function run(){
    shown=null;
    const days=offsets.value.trim()?offsets.value.split(',').map(t=>t.trim()):[];
    if(!n.value||!shift.value||!n.checkValidity()||!shift.checkValidity()||days.length>100||days.some((d,i)=>!/^\d+$/.test(d)||+d>1825||i&&+d<=+days[i-1])||(away.value&&!date.value)){
      message.textContent='Use whole counts (1–500), delay 0–52, increasing day offsets (0–1825) and a date for any absence.';return;
    }
    const settings={target:+n.value,shift:+shift.value,offsets:days.map(Number),away:away.value,week:date.value?dayText(mondayOf(dayIndex(date.value))):''};
    const plan=datedRun(r,+n.value,settings);
    if(!plan||!base){result.replaceChildren(panel(peakText(null)));return;}
    if(settings.away&&!plan.weeks.some(w=>w.absent)){message.textContent='Absence falls outside the visible forecast. Choose another week.';return;}
    shown=settings;
    message.textContent='Preview only. Save to use these assumptions in the feasibility review.';
    let start=0;
    const chart=h('div'), details=h('div');
    const weeks=plan.weeks;
    const cap=Math.max(1,...weeks.map(w=>w.after),...base.weeks.map(w=>w.after));
    function draw(){
      const view=weeks.slice(start,start+12);
      chart.replaceChildren(h('div',{class:'row'},
        action('← Earlier',()=>{start=Math.max(0,start-12);draw();}),
        action('Peak week',()=>{start=12*Math.floor(weeks.indexOf(plan.peak)/12);draw();}),
        action('Later →',()=>{if(start+12<weeks.length)start+=12;draw();}),
        h('span',{class:'muted'},'Weeks '+(start+1)+'–'+(start+view.length)+' of '+weeks.length)),
        h('div',{class:'weekgrid'},view.map((w,i)=>{
          const b=base.weeks[start+i];
          const bar=(v,color)=>h('span',{style:{height:(v/cap*100)+'%',background:color}});
          return h('button',{class:'weekbar',onclick:()=>select(w),title:peakText({peak:w})},
            h('strong',{},w.after+'h'),h('div',{},bar(b?.after||0,'#8da2af'),bar(w.after,'#c9572c')),
            fmtShort(w.date));
        })));
      select(view.includes(plan.peak)?plan.peak:view[0]);
    }
    function select(w){
      details.replaceChildren(line(fmt(w.date)+' · '+(w.phase||'Before startup'),w.enrolled+' starts · '+w.screened+' screens · '+w.visits+' visits · '+w.added+' h requested'+(w.absent?' · '+person(w.absent).name+' away':'')),
        line('Unplaced work',w.before+' h existing → '+w.after+' h with study',Object.entries(w.byKind).map(([k,v])=>k+' '+v+'h').join(' · ')||'All work placed'),appointmentDetails(w));
    }
    result.replaceChildren(h('section',{class:'hero'},h('div',{},kicker('Scenario · highest total unplaced hours'),h('h2',{},peakText(plan)),h('p',{},'Original request peak · '+peakText(base))),
      h('div',{class:'metrics'},metric(plan.target,'Participants'),metric(plan.over,'Weeks adding conflicts'),metric(plan.offsets.length,'Visits per person'),metric(plan.weeks.length,'Weeks modelled'))),
      panel(h('h2',{},'Hours the planner could not place'),h('p',{},'Grey · original request     /     Orange · scenario. Choose a week to inspect its workload.'),chart,details),
      panel(h('h2',{},'Scheduling assumptions'),h('p',{},'First enrollment window opens '+fmt(plan.start)+'. Starts spread evenly. Standard screening is seven days before enrollment unless the protocol specifies otherwise. Existing study starts use logged enrollment weeks and remaining targets spread to close. Existing visits have priority. The planner reserves staff and facilities together. Review a proposed scenario directly because changing enrollment also moves appointment dates.'),
        h('p',{},'Visit days · '+(plan.offsets.join(', ')||'None')),
        h('p',{},plan.startup?plan.startup+' weeks available before launch.':'No lead time. Startup work is missing from this scenario.'),
        h('p',{},'Appointment hours include the lead and investigator. Administration, oversight and startup reserve the same staff calendar. Open Calendar for the dated breakdown. Each missed visit is charged to its nominal week. Follow-up demand stays visible even if a screen cannot fit. '+(plan.truncated?'Partial horizon · capped at 260 weeks or 400 visits.':'Complete nominal follow-up included.'))));
    start=12*Math.floor(weeks.indexOf(plan.peak)/12);draw();
  }
  function store(){
    if(!shown)return;
    r.calendar=structuredClone(shown);r.replyDraft={...r.replyDraft,n:String(shown.target)};
    save();go(7,r.id);
  }
  const form=panel(line(r.protocol?'Reviewed schedule · '+r.protocol.name:'Inferred schedule',r.protocol?'Visit dates and procedures come from revision '+r.protocol.version:'Add a reviewed procedure table or set visit days below.',h('div',{class:'row'},jump('Protocol table',10,r.id),jump('Calendar',11,r.id))),h('div',{class:'scenariofields'},field('Participants',n),field('Delay · weeks',shift),field('Visit offsets · days',offsets),field('Staff away',away),field('Week containing',date)),
    h('div',{class:'row'},action('Compare scenario',run,true),action('Use preview in review',store),jump('Back to review',7,r.id)),message);
  form.addEventListener('input',()=>{shown=null;message.textContent='Inputs changed. Compare the scenario again before saving.';});
  run();
  return h('div',{class:'forecast17'},kicker('Dated workload · '+r.name),h('h1',{},'When will the team be stretched?'),form,result);
}
