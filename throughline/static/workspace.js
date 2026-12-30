'use strict';
function pick20(items,value,label){
  return h('select',{'aria-label':label},items.map(v=>{const [key,name]=Array.isArray(v)?v:[v,v||'None'];return h('option',{value:key,selected:key===value},name)}));
}
const field20=(title,el)=>h('label',{},title,el);
const number20=(title,value,min=0,max=480,step=30)=>h('input',{'aria-label':title,type:'number',min,max,step,value});
function libraryPage(){
  const site=S.site,lib=Ops.library(site),policy=Ops.policy(site);
  const names=Object.keys(lib),list=h('div',{class:'menu20'}),form=h('div'),title=h('h2');
  const budget=Object.entries({admin:'Admin · h/week',follow:'Follow-up admin · h/week',oversight:'Investigator · h/week',startup:'Startup spread · weeks'}).map(([key,label])=>[key,field20(label,number20(label,policy[key],key==='startup'?1:0,key==='startup'?52:40,key==='startup'?1:.5))]);
  async function commit(changes){
    const copy=structuredClone(site);Object.assign(site,changes);
    await save();
    if(failed){for(const k of Object.keys(changes))if(!(k in copy))delete site[k];Object.assign(site,copy);return;}
    toast('Site settings saved');render();
  }
  function edit(key){
    list.replaceChildren(...names.map(k=>action(k,()=>edit(k),k===key)),action('+ New procedure',()=>edit(null)));
    const item={...(lib[key]||lib.Routine)};
    const name=h('input',{type:'text',value:key||'',disabled:!!key,maxlength:60,'aria-label':'Procedure name'});
    const roles=pick20(['Clinical team','Coordinator','Research nurse','Regulatory','Data manager'],item.role,'Assigned role');
    const cert=pick20(['',...SETUP.certs],item.cert,'Training');
    const room=pick20(['',...SETUP.facilities],item.facility,'Facility');
    const boxes=Object.entries({minutes:'Activity',prep:'Preparation',notes:'Documentation',follow:'Follow-up',pi:'Investigator'}).map(([k,label])=>[k,field20(label,number20(label,item[k],k==='minutes'?30:0))]);
    const summary=h('p',{class:'hint20'}),error=h('p',{role:'alert'});
    function update(){
      item.role=roles.value;item.cert=cert.value;item.facility=room.value;
      for(const [k,box] of boxes)item[k]=+box.querySelector('input').value;
      const trained=site.staff.filter(p=>(item.role==='Clinical team'?['Coordinator','Research nurse'].includes(p.role):p.role===item.role)&&(!item.cert||p.certs?.includes(item.cert)));
      summary.textContent=(item.minutes+item.prep+item.notes+item.follow+item.pi)+' staff minutes · '+trained.length+' qualified leads · '+(item.facility?(site.facilities[item.facility]||0)+' available units':'no facility needed');
    }
    const fields=h('div',{class:'fields20'},field20('Assigned role',roles),field20('Training',cert),field20('Facility',room),boxes.map(x=>x[1]));
    fields.oninput=update;update();
    form.replaceChildren(kicker('Site defaults · minutes'),field20('Procedure name',name),fields,summary,
      h('p',{class:'muted'},'Clinical team means a coordinator or research nurse. Preparation, documentation and follow-up use the lead in one continuous block. Investigator time overlaps the activity. A reviewed table retains its activity minutes. Other settings apply when planning again.'),
      error,action('Save procedure',async()=>{
        const k=name.value.trim();update();
        if(!k||(!key&&([...names,'Omit','__proto__','constructor','prototype'].some(n=>n.toLowerCase()===k.toLowerCase()))))return error.textContent='Choose a new, unique name.';
        if(boxes.some(([,b])=>{const x=b.querySelector('input');return !x.value||!x.checkValidity()})||item.pi>item.minutes||item.minutes+item.prep+item.notes+item.follow>480||k==='Chemo infusion'&&item.minutes<120)return error.textContent='Use 30-minute blocks. Lead time must fit eight hours, investigator time must fit the activity, and infusion needs at least two hours.';
        S.lastProcedure=k;await commit({procedures:{...site.procedures,[k]:item}});
      },true));
  }
  edit(names.includes(S.lastProcedure)?S.lastProcedure:names[0]);
  return h('div',{class:'v20'},kicker(site.name),h('h1',{},'Procedure library'),
    panel(h('div',{class:'split20'},list,form)),panel(h('h2',{},'Recurring study work'),h('p',{},'Startup hours come from each study. The remaining settings apply per study each week.'),
    h('div',{class:'fields20'},budget.map(x=>x[1])),action('Save recurring work',()=>{
      for(const [key,b] of budget){const x=b.querySelector('input');if(!x.value||!x.checkValidity())return toast('Check hours and week counts');policy[key]=+x.value;}
      commit({office:policy});
    }),jump('Open calendar',11)));
}
function calendarPage(){
  const site=S.site,requests=site.requests.filter(r=>!r.decision);
  const choice=pick20([['','Existing studies only'],...requests.map(r=>[r.id,'With '+r.name])],requests.find(q=>q.id===S.request)?.id||requests[0]?.id||'','Calendar scenario');
  const body=h('div'),who=pick20([['','All staff'],...site.staff.map(p=>[p.id,p.name])],'','Calendar staff');
  const first=mondayOf(dayIndex(site.today));
  const date=h('input',{type:'date',value:dayText(first),'aria-label':'Week containing'});
  let run,index=0;
  function load(){
    const r=requests.find(x=>x.id===choice.value);
    const base={id:'empty-plan',name:'Calendar',start:site.today,months:site.trials.some(t=>t.transition)?58:12,treatment_months:1,visits_per_month:1,needs:{}};
    const n=r?+(r.replyDraft?.n||r.calendar?.target||r.ask):0;
    run=datedRun(r||base,n,r?.calendar||{},true);
    if(!run){body.replaceChildren(panel('Schedule unavailable. Check the request start and screening assumptions.'));return;}
    if(r)S.request=r.id;
    draw(0);
  }
  function draw(i){
    if(!run)return;
    index=Math.max(0,Math.min(run.weeks.length-1,i));const w=run.weeks[index];date.value=w.date;
    const blocks=[],missed=[];
    const add=(day,at,len,lead,id,task,study,room,isNew)=>{if(len&&(!who.value||id===who.value))blocks.push({day,at,len,lead,task,study,room,isNew})};
    for(const x of w.office){
      for(const b of x.blocks)add(b.day%7,b.at,b.slots,b.lead,b.leadId,x.name,x.study,'',x.isNew);
      if(x.missing)missed.push([x.study,x.name+' · '+x.missing+' h', 'Staff capacity']);
    }
    for(const a of w.appointments){
      if(!a.date){missed.push([a.study+' · '+a.id,a.label+' · '+a.hours+' h',a.reason]);continue;}
      for(const p of a.parts){
        const day=dayIndex(a.date)-dayIndex(w.date);
        const addLead=(at,n,text)=>add(day,at,n,p.lead,p.leadId,text+' · '+a.id,a.study,text===p.name?p.unit:'',a.isNew);
        addLead(p.at,p.before,'Prep · '+p.name);addLead(p.clinical,p.duration,p.name);
        addLead(p.clinical+p.duration,p.notes/30,'Documentation');addLead(p.clinical+p.duration+p.notes/30,p.follow/30,'Follow-up');
        add(day,p.clinical,p.piSlots,p.pi,p.piId,'Review · '+p.name+' · '+a.id,a.study,'',a.isNew);
      }
    }
    blocks.sort((a,b)=>a.at-b.at||a.lead.localeCompare(b.lead));
    const dayCards=Array.from({length:5},(_,d)=>{
      const items=blocks.filter(b=>b.day===d);
      return h('section',{},h('strong',{},['Mon','Tue','Wed','Thu','Fri'][d]+' · '+fmtShort(dayText(dayIndex(w.date)+d))),kicker(items.reduce((s,b)=>s+b.len/2,0)+' hours'),
        items.length?items.map(b=>h('div',{class:'block20'+(b.isNew?' proposed':'')},h('b',{},Ops.time(b.at)+'–'+Ops.time(b.at+b.len)),h('div',{},b.task),h('small',{},b.lead+' · '+b.study+(b.room?' · '+b.room:'')))):'No bookings');
    });
    const trouble=run.weeks.findIndex((x,i)=>i>index&&x.after>0);
    body.replaceChildren(h('div',{class:'row'},action('← Previous',()=>draw(index-1)),action('Next →',()=>draw(index+1)),action('Peak conflict',()=>draw(run.weeks.indexOf(run.peak))),action('Next conflict',()=>trouble<0?toast('No later conflict'):draw(trouble)),kicker('Week '+(index+1)+' / '+run.weeks.length)),
      h('p',{},'Site demand · '+w.clinicHours+' appointment hours + '+w.deskHours+' office hours · '+w.after+' h unplaced. '+(w.absent?person(w.absent).name+' away. ':'')+(run.truncated?'Partial horizon. ':'')),
      h('details',{open:missed.length>0},h('summary',{},missed.length+' unplaced items across all staff'),h('div',{class:'miss20'},missed.map(m=>line(...m)))),
      h('p',{class:'muted'},'Teal · existing studies. Orange · proposed. The staff filter affects booked blocks only. Times are local planning slots.'),
      h('div',{class:'week20'},dayCards));
  }
  choice.onchange=load;who.onchange=()=>draw(index);date.onchange=()=>{if(date.value)draw((mondayOf(dayIndex(date.value))-first)/7)};
  if(S.implDate)choice.value='';
  load();
  if(S.implDate){draw(Math.floor((dayIndex(S.implDate)-first)/7));delete S.implDate;}
  return h('div',{class:'v20'},kicker('Staff and facilities · planning only'),h('h1',{},'Operational calendar'),panel(h('div',{class:'row'},choice,who,date,jump('Procedure settings',12)),body));
}
