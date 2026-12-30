'use strict';
function protocolPage(trial=null,stage=null){
  const r=trial||currentRequest();
  if(!r)return panel(h('h2',{},'Start with a sponsor request'),jump('Requests',1));
  if(!trial&&r.decision)return panel(h('h2',{},'Recorded protocol locked'),jump('View decision',7,r.id),jump('Choose a request',1));
  const source=h('textarea',{rows:5,placeholder:'Paste a fictional protocol or copy a table from a spreadsheet. Keep empty cells.'},r.sourceText||'');
  const input=h('input',{type:'file',accept:'.docx,.pdf,.csv,.txt,.tsv,.md'});
  const result=h('div'),notice=h('p',{role:'status',class:'muted'});
  let filename='Pasted schedule',dirty=false;
  source.oninput=()=>{dirty=true;result.replaceChildren();notice.textContent='Source changed. Read the table again.'};
  const history=r.scheduleVersions||[],lib=Ops.library(S.site);
  const current=!trial&&r.protocol?panel(kicker('Reviewed schedule · revision '+r.protocol.version),
    h('h2',{},r.protocol.name),line(r.protocol.visits.length+' follow-up visits · '+(r.protocol.screen?'protocol screening':'standard screening'),r.protocol.note),
    h('details',{},h('summary',{},'View saved revisions and source'),history.slice().reverse().map(v=>h('div',{},
      h('h3',{},'Revision '+v.version+' · '+v.name+' · '+v.reviewed),h('pre',{},v.source),h('p',{},v.note),
      [v.screen,...v.visits].filter(Boolean).map(t=>line(t.label+' · day '+t.day+' (−'+t.early+'/+'+t.late+')',t.tasks.map(a=>a.name+' · '+a.minutes+' min').join(' / ')))))),
    h('div',{class:'row'},jump('Amendment impact',13,r.id),jump('Forecast',8,r.id,true),action('Simulation lab',()=>{S.site.sim18={...S.site.sim18,request:r.id};go(9);}),action('Edit saved table',()=>{source.value=(r.protocol.eligibility||'')+'\n\n'+r.protocol.source;read({text:source.value},r.protocol.name)}))):null;
  async function read(payload,name){
    notice.textContent='Reading locally…';result.replaceChildren();dirty=false;filename=name;
    try{
      const parsed=await api('/api/schedule',payload);
      if(dirty)return;
      source.value=parsed.text;
      const choice=h('select',{'aria-label':'Table'},parsed.tables.map((t,i)=>h('option',{value:i},'Table '+(i+1)+' · line '+t.line+' · '+t.visits.length+' visits')));
      const preview=h('div');
      const select=()=>preview.replaceChildren(review(parsed.tables[+choice.value],parsed.eligibility));
      choice.onchange=select;
      result.replaceChildren(panel(h('div',{class:'row'},h('h2',{},'Check the schedule'),choice),
        h('details',{},h('summary',{},'Eligibility reader · '+parsed.criteria.length+' lines before the table'),h('p',{},'For comparison only. This does not replace the request’s eligibility criteria.'),
          parsed.criteria.map(c=>line(c.text,c.limits.join(' · ')||c.kind)))),preview);
      select();notice.textContent='Check every visit, mark and workload assumption. Nothing is applied until confirmed.';
      result.scrollIntoView({block:'start'});
    }catch(e){notice.textContent=e.message;}
  }
  async function load(){
    const file=input.files[0];if(!file)return;
    if(file.size>8000000){notice.textContent='Choose a file under 8 MB.';return;}
    const reader=new FileReader();
    reader.onload=()=>read({name:file.name,file:reader.result.split(',')[1]},file.name);
    reader.onerror=()=>{notice.textContent='File could not be read.'};reader.readAsDataURL(file);
  }
  input.onchange=load;
  function review(table,excerpt){
    if(table.issues.length)return panel(h('h2',{},'Check column alignment'),table.issues.map(x=>h('p',{},x)),h('pre',{},table.source),h('p',{},'Correct the pasted text above and read again. Ambiguous columns cannot be applied.'));
    const num=(label,v,min,max,step=1)=>h('input',{type:'number',value:v??'',min,max,step,'aria-label':label});
    const headers=table.visits.map(v=>({label:v.label,day:num(v.label+' day',v.day,-90,1825),early:num(v.label+' early',v.early,0,30),late:num(v.label+' late',v.late,0,30)}));
    const rows=table.rows.map(row=>{
      const proc=h('select',{'aria-label':row.name+' mapping'},['',...Object.keys(lib),'Omit'].map(p=>h('option',{value:p,selected:p===row.procedure},p||'Map this row')));
      const existing=r.protocol?.source.trim()===table.source.trim()?[r.protocol.screen,...r.protocol.visits].filter(Boolean).flatMap(v=>v.tasks).find(t=>t.name===row.name):null;
      if(existing)proc.value=existing.procedure;
      const mins=num(row.name+' minutes',existing?.minutes??lib[proc.value]?.minutes??row.minutes,30,480,30);
      proc.onchange=()=>{if(lib[proc.value])mins.value=lib[proc.value].minutes;refresh();};
      const cells=row.marks.map((m,i)=>h('select',{'aria-label':row.name+' '+headers[i].label,title:'Source mark: '+(row.raw[i]||'blank')},
        m===null?h('option',{value:'?'},'? '+row.raw[i]):null,h('option',{value:'1',selected:m===true},'✓'),h('option',{value:'0',selected:m===false},'–')));
      return {row,proc,mins,cells};
    });
    const grid=h('div',{class:'labtable'},h('table',{},h('thead',{},h('tr',{},['Source activity','Resource','Minutes',...headers.map(v=>v.label)].map(x=>h('th',{},x)))),
      h('tbody',{},['day','early','late'].map((k,i)=>h('tr',{},h('td',{colspan:'3'},['Day from enrollment','Days early','Days late'][i]),headers.map(v=>h('td',{},v[k])))),
      rows.map(x=>h('tr',{},h('td',{},x.row.name),h('td',{},x.proc),h('td',{},x.mins),x.cells.map(c=>h('td',{},c)))))));
    const totals=h('p',{class:'muted'});
    function refresh(){
      const minutes=rows.reduce((sum,x)=>sum+(x.proc.value&&x.proc.value!=='Omit'?Ops.hours([{name:x.row.name,procedure:x.proc.value,minutes:+x.mins.value}],lib)*60*x.cells.filter(c=>c.value==='1').length:0),0);
      const count=rows.filter(x=>x.proc.value&&x.proc.value!=='Omit').reduce((s,x)=>s+x.cells.filter(c=>c.value==='1').length,0);
      const prior=r.protocol?[r.protocol.screen,...r.protocol.visits].filter(Boolean).flatMap(v=>v.tasks).reduce((s,x)=>s+Ops.hours([x],lib)*60,0):null;
      totals.textContent=count+' mapped procedure occurrences · '+(minutes/60)+' staff hours per full table including investigator time.'+(prior!==null?' Previous revision: '+prior/60+' h. Change: '+(minutes-prior)/60+' h.':'')+' Unresolved rows and any added standard screen excluded.';
    }
    refresh();
    const revision=h('input',{type:'text',value:filename,'aria-label':'Version label'}),note=h('input',{type:'text',placeholder:'Corrections, omitted rows or assumptions', 'aria-label':'Review notes'});
    const sign=h('input',{type:'checkbox'}),err=h('p',{role:'alert',style:{color:'var(--bad)'}});
    grid.oninput=()=>{sign.checked=false;refresh()};
    const invalid=e=>!e.value||!e.checkValidity();
    const eligibility=h('textarea',{rows:5,'aria-label':'Eligibility excerpt'},excerpt||'');
    const impact=h('div');
    eligibility.oninput=()=>{sign.checked=false;impact.replaceChildren()};
    grid.addEventListener('input',()=>impact.replaceChildren());
    async function apply(e,preview=false){
      const block=t=>{err.textContent=t;return false};
      if(rows.some(x=>x.proc.value!=='Omit'&&!x.cells.some(c=>c.value==='1')))return block('Assign every activity to a visit or explicitly omit it.');
      if(dirty||(!preview&&!sign.checked)||!revision.value.trim())return block('Confirm your review and label this revision.');
      if(headers.some(v=>[v.day,v.early,v.late].some(invalid)))return block('Check all days and windows. Use whole calendar days.');
      if(rows.some(x=>!x.proc.value||x.proc.value!=='Omit'&&(invalid(x.mins)||x.cells.some(c=>c.value==='?'))))return block('Resolve every unknown mark and resource. Use 30-minute increments.');
      if(rows.some(x=>x.proc.value==='Omit')&&!note.value.trim())return block('Record why an activity is omitted.');
      if(rows.some(x=>x.proc.value==='Chemo infusion'&&+x.mins.value<120))return block('The planner assumes at least 120 minutes per infusion.');
      const all=headers.map((v,i)=>({day:+v.day.value,early:+v.early.value,late:+v.late.value,label:v.label,
        tasks:rows.filter(x=>x.proc.value!=='Omit'&&x.cells[i].value==='1').map(x=>({name:x.row.name,procedure:x.proc.value,minutes:+x.mins.value,line:x.row.line}))}));
      if(all.some((v,i)=>!v.tasks.length||i&&v.day<=all[i-1].day)||all.filter(v=>v.day<0).length>1||all.at(-1).day<0)return block('Use increasing visit days, one optional negative screening day and at least one procedure per visit.');
      if(all.some(v=>v.tasks.some(t=>t.procedure==='Consent')&&v.day>=0))return block('The model handles consent at screening. Review this visit or omit the row with a reason.');
      const screen=all[0].day<0?all.shift():null;
      if(screen&&screen.day+screen.late>=0)return block('Screening must finish before day zero.');
      const protocol={eligibility:eligibility.value,version:history.length+1,name:revision.value.trim(),source:table.source,sourceLine:table.line,reviewed:new Date().toISOString(),note:note.value,screen,visits:all,
        omitted:rows.filter(x=>x.proc.value==='Omit').map(x=>x.row.name)};
      if(stage)return stage(protocol);
      if(preview){
        err.textContent='';
        await showImpact(impact,r,r.protocol,protocol);
        impact.scrollIntoView({block:'start'});
        return;
      }
      if(!confirm('Use this reviewed schedule for '+r.name+'? Prior schedule revisions remain available. The current scenario and reply draft will be reset.'))return;
      e.currentTarget.disabled=true;
      const before=structuredClone(S.site);
      r.scheduleVersions=[...history,protocol];r.protocol=protocol;
      delete r.calendar;delete r.replyDraft;delete r.evidenceReview;
      if(S.site.sim18?.edits)delete S.site.sim18.edits[r.id];
      S.site.sim18={...S.site.sim18,request:r.id};
      await save();
      if(failed){S.site=before;render();return;}
      go(8,r.id);
    }
    return panel(h('details',{},h('summary',{},'Original table · line '+table.line),h('pre',{},table.source)),
      h('p',{},'Day 0 is enrollment. Week 2 means day 14. Screening defaults to day −7. Missing window rows default to exact dates. Check protocol-specific conventions. Blank cells mean no visit activity.'),
      grid,totals,h('p',{},'Rows run in order, with qualified staff and a shared facility for each procedure. Minutes are editable activity durations. Lead time, qualifications, facilities and investigator overlap come from Procedures. Without a negative day, standard screening is added.'),
      h('label',{},'Eligibility excerpt for Amend · verify headings and exclusions',eligibility),h('label',{},'Version label',revision),h('label',{},'Review notes',note),h('label',{},sign,' I checked the source, day convention, screening, marks, durations and windows.'),err,
      h('div',{class:'row'},!trial&&r.protocol?action('Preview amendment impact',e=>apply(e,true)):null,action(stage?'Use in implementation plan':'Apply reviewed schedule',apply,true)),impact);
  }
  return h('div',{class:'protocol19'},kicker('Protocol · '+r.name),h('h1',{},'Schedule of activities'),current,
    panel(h('h2',{},'Read a fictional protocol'),h('p',{},'Word tables, CSV, TSV, Markdown or pasted text. PDF support requires selectable aligned text with explicit cells. Review one table at a time. Only the reviewed table and its mappings are saved here.'),input,source,
      h('div',{class:'row'},action('Read pasted table',()=>read({text:source.value},'Pasted schedule'),true),action('Try example protocol',()=>read({example:true},'Fictional example')),action('Try example amendment',()=>read({amendment:true},'Fictional amendment')),trial?null:jump('Review request',7,r.id)),notice),result);
}
