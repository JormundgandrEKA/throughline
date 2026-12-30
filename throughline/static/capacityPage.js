'use strict';
function local22(site){
 const start=dayIndex(site.today),end=start+56,cut=mondayOf(start);
 const active=site.trials.filter(t=>t.status!=='Closed');
 const weeks=[];
 for(let i=24;i>0;i--){
   const date=dayText(cut-i*7);
   const due=active.filter(t=>t.start<=date&&date<=t.enroll_end);
   const logs=due.map(t=>(t.log||[]).find(r=>r.week===date));
   if(due.length&&logs.every(r=>Number.isInteger(r?.enrolled)))weeks.push(logs.reduce((a,b)=>a+b.enrolled,0));
 }
 const pace=weeks.length>=12?Math.round(weeks.reduce((a,b)=>a+b,0)*8/weeks.length):null;
 const run=datedRun({id:'capacity22',name:'Site capacity',start:site.today,months:58,treatment_months:1,visits_per_month:1,needs:{}},0,{},true);
 if(!run||run.truncated)return {weeks,pace};
 const appointments=run.weeks.flatMap(w=>w.appointments);
 const rows=active.map(t=>{
   const ids=new Map();
   for(const a of appointments){
     if(a.trial!==t.id||!a.id.startsWith(t.id+'-projected-')||dayIndex(a.anchor)<start||dayIndex(a.anchor)>=end)continue;
     const id=a.id.replace(/-F\d+$/,'');
     if(!ids.has(id))ids.set(id,[]);
     if(!a.date)ids.get(id).push(a.reason);
   }
   const failures=[...ids.values()].flat();
   return [t.name,ids.size,[...ids.values()].filter(v=>!v.length).length,[...new Set(failures)].join(' · ')||'—'];
 }).filter(r=>r[1]);
 return {weeks,pace,rows,planned:rows.reduce((n,r)=>n+r[1],0),fit:rows.reduce((n,r)=>n+r[2],0)};
}
function capacityPage(){
 const site=S.site,local=local22(site);
 const table=(headers,rows)=>h('div',{class:'labtable'},h('table',{},h('thead',{},h('tr',{},headers.map(t=>h('th',{},t)))),h('tbody',{},rows.map(r=>h('tr',{},r.map(t=>h('td',{},String(t))))))));
 const hero=h('section',{class:'hero'},h('div',{},kicker(site.name+' · '+site.today+' → '+dayText(dayIndex(site.today)+55)),h('h2',{},'Eight-week site outlook'),
 h('p',{},local.pace===null?'Reporting is too sparse for a site pace estimate. Missing reports are unknown.':'Pace extrapolates complete reporting weeks. Study mix and referrals can change.')),
 h('div',{class:'metrics'},metric(local.planned??'—','Planned starts'),metric(local.fit??'—','Fully placed courses'),metric(local.weeks.length+' / 24','Complete weeks'),metric(local.pace??'—','Pace estimate')));
 const period=site.today+' to '+dayText(dayIndex(site.today)+55);
 const saved=site.claims22?.[site.today];
 const claim=number20('Stated starts',saved?.n??'',0,10000,1);
 const source=h('input',{'aria-label':'Statement source',maxlength:100,value:saved?.source||'',placeholder:'Fictional source or assumption'});
 const gap=h('div');
 const comparison=()=>{
   gap.replaceChildren();
   if(!claim.value||!claim.checkValidity())return gap.append('Enter a whole number for the same site, studies and eight-week period.');
   const n=+claim.value;
   const relative=m=>m==null?'Unavailable':m===n?'Matches the stated number':Math.abs(m-n)+(m<n?' below statement':' above statement');
   const rows=[['Planned starts',local.planned??'—',relative(local.planned)],['Fully placed courses',local.fit??'—',relative(local.fit)],['Recent reporting pace',local.pace??'—',relative(local.pace)]];
   const note=local.fit==null?'No calendar comparison available.':n>local.fit?(n-local.fit)+' stated starts are unsupported by the current booking plan. Changes to allocation or staffing could alter this gap.':'The current plan places at least this many courses. Screening slots alone do not establish recruitment.';
   const report=['Throughline 0.22 | Fictional capacity review',site.name+' | '+period,'Stated starts '+n+' | '+(source.value.trim()||'Unattributed scenario'),...rows.map(x=>x.join(' | ')),local.weeks.length+' complete weeks of 24',note,'These are projections. Actual delivery is unknown.',...(local.rows||[]).map(x=>x.join(' | '))];
   gap.append(table(['Evidence','Starts','Comparison'],rows),h('p',{},note),h('div',{class:'row'},
     action('Save statement',async()=>{
       if(!source.value.trim())return toast('Enter the statement source or label it as a scenario.');
       const copy=structuredClone(site);
       site.claims22={...site.claims22,[site.today]:{n,source:source.value.trim()}};
       await save();if(failed){S.site=copy;render();return;}toast('Statement saved for this period');
     },true),
     action('Export site comparison',()=>{
       const url=URL.createObjectURL(new Blob([report.join('\n')],{type:'text/plain;charset=utf-8'}));
       h('a',{href:url,download:'site-capacity.txt'}).click();setTimeout(()=>URL.revokeObjectURL(url),2000);
     })));
 };
 claim.oninput=source.oninput=comparison;comparison();
 const stated=panel(kicker('Site statement · '+period),h('h2',{},'What did the site say it could enroll?'),
   h('p',{},'Use a fictional site-wide number across the current studies. Saving replaces the statement for this site date. Actual delivery is unknown.'),
   h('div',{class:'row'},field20('Stated starts',claim),field20('Statement source',source)),gap);
 const scenario=panel(h('h2',{},'Can the current plan fit?'),
 !local.rows?'Calendar unavailable or incomplete. Check screening assumptions.':local.rows.length?table(['Study','Planned starts','All visits placed','Reasons for gaps'],local.rows):'No new starts in this window.',
 h('p',{class:'muted'},'Each planned start needs its screening attempts and follow-up appointments placed across the planning horizon. Office work competes for staff. This checks the existing allocation only. Pace requires 12 of 24 prior weeks with counts from every currently listed non-closed study enrolling that Monday.'),
 h('div',{class:'row'},jump('Inspect calendar',11),jump('Test an amendment',14)));
 const seed=number20('Synthetic seed',8124,1,999999,1);
 const cut=pick20(['24','32','40','48','56','64','72'],'72','Forecast after week');
 const pledge=number20('Synthetic pledge','',0,10000,1);
 const absent=h('input',{type:'checkbox'});
 const out=h('div');
 function draw(){
   if(!pledge.checkValidity())return out.replaceChildren('Enter a whole nonnegative pledge or leave it blank.');
   if(!seed.value||!seed.checkValidity())return out.replaceChildren('Use an integer seed between 1 and 999999.');
   const k=+cut.value;
   const {site:profile,plans,history,truth,away}=Capacity22.generate(site,+seed.value,k+8,absent.checked?k:null);
   const prefix=history.slice(0,k);
   const z=Capacity22.inputs(profile,plans,prefix);
   const recent=prefix.slice(-24);
   const max=Math.max(1,...recent.map(r=>r?.enrolled||0));
   const chart=h('div',{class:'history22'},recent.map((r,i)=>h('div',{title:'Week '+(k-23+i)+(r?' · '+r.referrals+' referrals · '+r.enrolled+' enrolled':' · missing')},
     h('span',{},r?r.enrolled:'?'),h('i',{class:!r?'unknown22':r.paused?'paused22':r.rival?'rival22':'',style:{height:(r?4+64*r.enrolled/max:68)+'px'}}),h('small',{},k-23+i))));
   const details=h('details',{},h('summary',{},'Weekly history · '+k+' weeks'),table(['Week','Intake','Referrals','Screens','Enrolled','Missed windows'],prefix.map((r,i)=>r?[i+1,[r.paused?'Paused':'Open',r.rival?'Competition':''].join(' '),r.referrals,r.screens,r.enrolled,r.misses]:[i+1,'Report missing','—','—','—','—']).reverse()));
   out.replaceChildren(kicker('Reported enrollments · last 24 weeks'),chart,h('p',{class:'muted'},'Teal · open   /   Gold · competing study   /   Plum · intake paused   /   ? · report missing. Earlier referrals may still enroll.'),details);
   if(!z)return out.append(h('p',{},'Estimate withheld. Need an open study, 12 reports in 24 weeks and three in the last eight.'));
   const p=Capacity22.predict(z,Evidence22.model);
   const reveal=h('div');
   if(absent.checked)out.append(h('p',{},away?away+' away for the forecast window.':'No consent-trained coordinator available to remove.'));
   out.append(h('h2',{},'Weeks '+(k+1)+'–'+(k+8)+' · predicted enrollments'),
     table(['24-week pace','8-week pace','Model low','Model centre','Model high'],[[z.long,z.short,p.low,p.mid,p.high]]),
     h('p',{},z.reported+' reports in 24 weeks. Replaying office work and recent visits leaves '+z.space+' screening slots. '+z.missed+' replayed visits do not fit.'),
     h('p',{class:'muted'},'The centre is the median of 21 similar histories. The range targets 80% coverage using separate calibration histories. Screening space limits the model, not the pace benchmarks.'),
     action('Reveal withheld outcome',()=>{
       const y=truth.slice(k,k+8).reduce((a,b)=>a+b,0);
       const actual=pledge.value&&pledge.checkValidity()?line('Synthetic pledge '+pledge.value+' · delivered '+y,y>=+pledge.value?'Pledge met or exceeded':(+pledge.value-y)+' below pledge'):null;
       reveal.replaceChildren(line(y+' enrolled · '+(y>=p.low&&y<=p.high?'inside':'outside')+' model range',
         'Absolute error · 24-week pace '+Math.abs(z.long-y)+' · 8-week pace '+Math.abs(z.short-y)+' · model '+Math.abs(p.mid-y)));if(actual){
         reveal.append(actual);
         const windows=[];
         for(let i=24;i<=k;i+=8){
           const total=truth.slice(i,i+8).reduce((a,b)=>a+b,0);
           windows.push([(i+1)+'–'+(i+8),+pledge.value,total,total-(+pledge.value)]);
         }
         const met=windows.filter(r=>r[3]>=0).length;
         reveal.append(h('h3',{},'Same pledge applied retrospectively'),table(['Weeks','Pledge','Delivered','Difference'],windows),
           h('p',{},'Met in '+met+' of '+windows.length+' non-overlapping windows. These simulated totals include missing reports. Any selected staffing absence affects only the final window. Earlier windows are retrospective examples, not independent forecasts.'));
       }
     },true),reveal);
 }
 pledge.oninput=absent.onchange=seed.oninput=cut.onchange=()=>out.replaceChildren('Inputs changed. Rebuild the history to forecast again.');
 const lab=panel(kicker('Separate synthetic exercise'),h('h2',{},'Forecast, then reveal'),
 h('p',{},'Uses this site’s staffing and study templates with varied availability, long-running recruitment, delayed referrals and reporting gaps. Generated events stay separate from saved logs and implementation plans.'),
 h('div',{class:'row'},field20('Synthetic seed',seed),field20('Forecast after week',cut),field20('Synthetic pledge',pledge),h('label',{},absent,' Coordinator away for eight weeks'),action('Rebuild history',draw)),out);
 const evidence=panel(h('h2',{},'Withheld results · eight weeks'),
 h('p',{},'Mean absolute error in participants. Lower is better. Northgate was excluded from training and calibration.'),
 table(['Test','Scored','8-week pace','24-week pace','Model','Bias','Range coverage'],Evidence22.stats.map(r=>[r.name,r.n+'/'+r.total,r.short,r.long,r.mae,r.bias,r.coverage+'%'])),
 h('p',{},'The model underestimates Northgate and trails its 24-week pace. No centre hit the screening cap in the first three tests. The last two rows reuse the same seeds with and without one coordinator. The range is experimental. Sparse histories are excluded from the error metrics.'),
 h('p',{class:'muted'},Evidence22.model.train.length+' training windows · '+Evidence22.cal+' calibration histories · three fictional templates. Bias is prediction minus outcome.'));
 draw();
 return h('div',{class:'v20'},kicker('Institutional capacity · fictional data'),hero,stated,scenario,lab,evidence);
}

