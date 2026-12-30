'use strict';
// The selected site supplies resources and trial templates only. Simulation
// settings are stored separately from trial logs, requests and decisions.
function labPage(){
 const site=S.site;
 const originals=Lab.templates(site);
 if(!originals.length)return panel(h('h2',{},'Simulation needs an active study'),action('Choose a demo site',siteSwitcher));
 const state=site.sim18||{};
 const cfg={seed:18,volume:1,loss:.09,absent:'',week:39,...state.cfg};
 const pending=site.requests.filter(r=>!r.decision);
 const request=options([['','Current studies only'],...pending.map(r=>[r.id,'Add '+r.name+' · '+r.ask+' requested'])],state.request||'');
 const plans=originals.map(p=>({...p,...(p.protocol?{}:state.edits?.[p.id])}));
 const start=mondayOf(dayIndex(site.today))-51*7;
 const day=d=>fmt(dayText(start+d)), stamp=d=>dayText(start+d);
 let extra=null,comparison=[],cut=state.cut||40, events=[],selected=0,view='Overview',reveal=false;
 const content=h('div'),tabs=h('div',{class:'row labtabs'}),chart=h('div'),ticker=h('b');
 const link=(name,fn)=>h('button',{class:'btn small',onclick:fn},name);
 function options(arr,val){return h('select',{},arr.map(([key,text])=>h('option',{value:key,selected:String(key)===String(val)},text)));}
 const number=(v,min,max)=>h('input',{type:'number',min,max,step:1,value:v});
 const field=(title,input)=>h('label',{},title,input);
 const seed=number(cfg.seed,1,999999),volume=options([[.65,'Light · 65%'],[1,'Usual · 100%'],[1.4,'Busy · 140%']],cfg.volume);
 const loss=options([[.018,'Low · 1.8%'],[.09,'Median · 9%'],[.218,'High · 21.8%']],cfg.loss);
 const absence=options([['','No extra leave'],...site.staff.map(s=>[s.id,s.name])],cfg.absent);
 const leave=number(cfg.week+1,1,78);
 function persist(){
   const edits=Object.fromEntries(plans.map(p=>[p.id,{offsets:p.offsets,minutes:p.minutes,window:p.window,procedure:p.procedure}]));
   site.sim18={cfg:{...cfg},request:extra?.id||'',edits,cut};save();
 }
 function run(){
   if(!seed.value||!leave.value||!seed.checkValidity()||!leave.checkValidity())return toast('Check seed and leave week.');
   Object.assign(cfg,{seed:+seed.value,volume:+volume.value,loss:+loss.value,absent:absence.value,week:+leave.value-1});
   build();persist();
 }
 const controls=h('div',{class:'labcontrols'},field('Seed',seed),field('Referral volume',volume),field('Noncompletion scenario',loss),field('Staff away',absence),field('Week',leave),action('Run simulation',run,true));
 const projection=h('div',{class:'row'},field('Prospective study',request),h('span',{class:'muted'},'Run to compare. The new study opens in simulation week 13.'));
 const slider=h('input',{type:'range',min:16,max:70,value:cut,'aria-label':'History cutoff'});
 slider.oninput=()=>{cut=+slider.value;reveal=false;renderLab();};
 slider.onchange=persist;
 function build(){
   plans.splice(originals.length);
   const r=pending.find(q=>q.id===request.value);
   extra=null;
   if(r){
     const t={...r,target:r.ask,visitOffsets:r.calendar?.offsets||[]};
     extra=Lab.templates({...site,trials:[...site.trials,t]}).at(-1);
     Object.assign(extra,extra.protocol?{}:(site.sim18?.edits?.[r.id]||{}),{open:12,name:'Proposed · '+r.name});
     plans.push(extra);
   }
   comparison=extra?Lab.simulate(site,{...cfg,plans:plans.slice(0,-1)}):[];
   events=Lab.simulate(site,{...cfg,plans});reveal=false;renderLab();
 }
 function table(heads,rows){
   return h('div',{class:'labtable'},h('table',{},h('thead',{},h('tr',{},heads.map(x=>h('th',{},x)))),h('tbody',{},rows.map(r=>h('tr',{},r.map(x=>h('td',{},x)))))));
 }
 function open(name){view=name;renderLab();}
 function impact(visible){
   const misses=es=>es.filter(e=>e.day<cut*7&&e.study!==extra.name&&e.type==='Window missed'&&e.visit!=='Screen').length;
   const a=misses(comparison),b=misses(visible);
   return a+' without → '+b+' with the request · change '+(b>a?'+':'')+(b-a);
 }
 function renderLab(){
   const visible=events.filter(e=>e.day<cut*7), counts=Lab.summary(visible,0,cut);
   ticker.textContent='Through week '+cut+' · '+day(cut*7-1);
   const groups=['Overview','Schedule','Visit ledger','Backtest'];
   tabs.replaceChildren(...groups.map(g=>action(g,()=>open(g),g===view)));
   const weekly=Array.from({length:cut},(_,i)=>Lab.summary(visible,i,i+1));
   const max=Math.max(1,...weekly.map(w=>(w.Visit||0)+(w.Screened||0)+(w['Window missed']||0)));
   chart.replaceChildren(h('div',{class:'labtrend'},weekly.map((w,i)=>{
     const actual=(w.Visit||0)+(w.Screened||0),miss=w['Window missed']||0;
     const title='Week '+(i+1)+' · '+day(i*7)+' · '+actual+' appointments, '+miss+' missed windows';
     return h('button',{title,'aria-label':title,onclick:()=>{view='Visit ledger';selected=i+1;renderLab();}},
       h('span',{style:{height:100*miss/max+'%',background:'#c9572c'}}),
       h('span',{style:{height:100*actual/max+'%',background:'#18776c'}}));
   })));
   if(view==='Overview'){
     const misses=visible.filter(e=>e.type==='Window missed');
     const causes={};for(const m of misses)causes[m.reason]=(causes[m.reason]||0)+1;
     const main=Object.entries(causes).sort((a,b)=>b[1]-a[1])[0];
     const headline=main?main[0]+' · '+main[1]+' missed windows':'All windows covered so far';
     content.replaceChildren(h('section',{class:'hero'},h('div',{},kicker('Main scheduling constraint'),h('h2',{},headline),h('p',{},'Seed '+cfg.seed+' · '+plans.length+' studies · '+(counts.Leave||0)+' staff-weeks away'),link('Inspect missed windows',()=>{selected=-1;open('Visit ledger');})),
       h('div',{class:'metrics'},metric(counts.Referral||0,'Unique referrals'),metric(counts.Enrolled||0,'Enrolled'),metric(counts.Visit||0,'Study visits'),metric(misses.length,'Missed windows'))),
       extra?panel(h('h2',{},extra.name+' · effect on existing studies'),
         line('Missed follow-up windows',impact(visible)),
         h('p',{class:'muted'},'Same seed, staff, leave and original study templates. This compares counts across two simulated histories. Referral outcomes and realized workloads can diverge.')):null,
       panel(h('h2',{},'Study activity'),table(['Study','Target','Referred','Agreed','Screened','Failed','Enrolled','Withdrew','Completed','Missed'],plans.map(p=>{
         const c=Lab.summary(visible.filter(e=>e.study===p.name),0,cut);
         return [p.name,p.target,...['Referral','Agreed','Screened','Screen failure','Enrolled','Withdrew','Completed','Window missed'].map(k=>c[k]||0)];
       })),line('Data quality',(counts['Repeat referral']||0)+' repeated referrals ignored · '+(counts['Awaiting records']||0)+' referrals had a two-week records delay.'),
       h('p',{class:'muted'},'Synthetic starts are staggered three weeks apart. A missed screening window ends the referral. Later visits can continue after a missed follow-up. No workspace logs are changed.')));
   }else if(view==='Schedule'){
     const list=options(plans.map((p,i)=>[i,p.name]),extra?.protocol?plans.length-1:0),editor=h('div');
     function edit(){
       const p=plans[+list.value],days=h('input',{type:'text',value:p.offsets.join(', ')}),windowSize=number(p.window,0,14),minutes=number(p.minutes,30,480);
       minutes.step=30;
       if(p.protocol){
         editor.replaceChildren(kicker('Reviewed protocol · '+p.protocol.name),...[p.protocol.screen,...p.protocol.visits].filter(Boolean).map(v=>line(v.label+' · day '+v.day+' (−'+v.early+'/+'+v.late+')',v.tasks.map(t=>t.name+' · '+t.minutes+' min').join(' / '))));
         return;
       }
       const proc=options(['Routine','Phlebotomy','ECG','Spirometry','Chemo infusion'].map(x=>[x,x]),p.procedure);
       const apply=()=>{
         const tokens=days.value.split(',').map(x=>x.trim()),offsets=tokens.map(Number);
         if(!minutes.value||!minutes.checkValidity()||!windowSize.value||!windowSize.checkValidity()||tokens.length>100||tokens.some((t,i)=>!/^\d+$/.test(t)||+t>1825||i&&+t<=offsets[i-1]))return toast('Use up to 100 increasing day offsets, window 0–14 and 30-minute blocks.');
         Object.assign(p,{offsets,procedure:proc.value,minutes:+minutes.value,window:+windowSize.value});
         persist();view='Overview';build();
       };
       editor.replaceChildren(field('Day offsets from the day after enrollment',days),
         h('div',{class:'labcontrols'},field('Procedure',proc),field('Minutes',minutes),field('Window ± days',windowSize),action('Apply and replay',apply,true)),
         h('p',{},'Every follow-up uses this template and site procedure settings. Administration and oversight use the same staff time. Screening needs a consent-trained coordinator or nurse, an investigator and an exam room. Each visit reserves qualified staff and one room, chair or lab simultaneously. Investigator time follows the procedure library. Infusions require at least two hours.'),
         h('p',{class:'muted'},'Slots start at 09:00 on research days. Dates are tried from the earliest permitted weekday. Study opening, participant enrollment and the previous visit constrain booking. Default offsets are inferred and capped at 52 visits. Only activity inside 78 weeks is simulated.'));
     }
     list.onchange=edit;edit();
     content.replaceChildren(panel(h('h2',{},'Schedule of activities'),field('Study',list),editor,action('Restore all visit templates',()=>{delete site.sim18?.edits;save();render();})));
   }else if(view==='Visit ledger'){
     const filter=options([['-1','Missed windows'],['0','All events'],...weekly.map((_,i)=>[i+1,'Week '+(i+1)+' · '+day(i*7)])],selected>cut?0:selected);
     const rows=h('div'),query=h('input',{placeholder:'Study or participant ID',type:'search'});
     function show(){
       const list=visible.filter(e=>(+filter.value===0||(+filter.value===-1?e.type==='Window missed':Math.floor(e.day/7)+1===+filter.value))&&(e.study+' '+e.id).toLowerCase().includes(query.value.toLowerCase())).reverse();
       rows.replaceChildren(h('p',{},list.length+' events · latest 150 shown'),table(['Date','Study','ID','Event','Window','Resources / reason'],list.slice(0,150).map(e=>[
         day(e.day),e.study,e.id,e.type+(e.visit?' · '+e.visit:''),e.visit?stamp(e.earliest)+' – '+stamp(e.latest):'—',
         e.lead?e.parts.map(a=>(9+Math.floor(a.at/2))+(a.at%2?':30':':00')+' · '+a.name+' · '+a.lead+(a.pi?' + '+a.pi:'')+(a.unit?' · '+a.unit:'')).join(' / '):e.reason||e.name||'—'
       ])));
     }
     filter.onchange=()=>{selected=+filter.value;show()};query.oninput=show;show();
     content.replaceChildren(panel(h('div',{class:'row'},filter,query,action('Export visible history',()=>{
       const a=h('a',{download:'fictional-'+cfg.seed+'-week-'+cut+'.json',href:URL.createObjectURL(new Blob([JSON.stringify({fictional:true,version:'0.22',cutoff:stamp(cut*7-1),cfg,plans,events:visible.map(e=>({...e,date:stamp(e.day)}))},null,2)],{type:'application/json'}))});
       a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
     })),rows));
   }else{
     const x=Lab.features(visible,cut,plans),left=plans.reduce((s,p)=>s+p.target,0)-(counts.Enrolled||0);
     const actual=reveal?Lab.summary(events,cut,cut+8).Enrolled||0:null;
     const methods=[['Previous 8 weeks',x[1]],['Previous 16 weeks ÷ 2',x[2]],['Ridge regression',Lab.predict(x,BENCH.weights)]];
     const score=BENCH.test;
     content.replaceChildren(panel(h('h2',{},'Next eight weeks · '+day(cut*7)+' to '+day((cut+8)*7-1)),
       h('p',{},left+' places left. Each forecast uses only events through the selected cutoff. Predictions are capped at remaining places.'),
       table(['Method','Forecast','Observed','Absolute error'],methods.map(([method,v])=>{const pred=Math.min(left,v);return [method,pred.toFixed(1),actual??'Hidden',reveal?Math.abs(pred-actual).toFixed(1):'—']})),
       action(reveal?'Hide outcome':'Reveal next 8 weeks',()=>{reveal=!reveal;renderLab()},true)),
       panel(h('h2',{},'Historical 0.18 benchmark · mean absolute error'),h('p',{},BENCH.training+' training windows · '+score.n+' held-out windows with open places. Lower is better.'),
         table(['Profile','Windows','8 weeks','16 weeks','Ridge'],[...BENCH.profiles,{name:'All',...score}].map(m=>[m.name,m.n,m.recent.toFixed(2),m.long.toFixed(2),m.ridge.toFixed(2)])),
         h('p',{class:'muted'},'The model predates shared office reservations. Its historical errors do not measure performance under this calendar. Same three site templates and simulator in both sets. Multiple windows per run are correlated. These scores test the model inside the simulation only. They do not change the sponsor reply.')));
   }
 }
 build();
 return h('div',{class:'lab18'},kicker('Fictional site · '+site.name),h('h1',{},'Simulation lab'),
   panel(controls,projection,h('div',{class:'row'},ticker,slider),chart,h('small',{},'Weekly appointments in teal · missed windows in orange · click a bar for details')),
   tabs,content,h('details',{},h('summary',{},'How this scenario was constructed'),h('p',{},'The lab uses the selected site’s staffing, facilities, active study names and targets in a separate synthetic calendar. The seed fixes random draws. Enrollment, leave, delays and cancellations are invented. Noncompletion settings approximate trial-level quartiles from 30,491 reconciled completed trials in the ClinicalTrials.gov / AACT snapshot of 31 October 2026. They are illustrative withdrawal assumptions only. Changes save locally.')));
}

