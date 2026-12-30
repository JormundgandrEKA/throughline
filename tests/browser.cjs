const {chromium}=require('playwright'), {spawn}=require('child_process'), fs=require('fs');
(async()=>{
 const app=spawn('python',['-u','-c',"from throughline import server; import tempfile; server.WORKSPACE=server.Path(tempfile.mkdtemp()); print(server.start()[1]); input()"],{cwd:require('path').resolve(__dirname,'..')});
 app.stderr.pipe(process.stderr);
 const url=await new Promise(r=>app.stdout.once('data',x=>r(x.toString().trim())));
 let b;
 try{
 b=await chromium.launch({headless:true});const p=await b.newPage({viewport:{width:1320,height:880}});p.setDefaultTimeout(12000);
 const errors=[];p.on('pageerror',e=>{console.log(e);errors.push(e)});p.on('dialog',async d=>{console.log(d.message());await d.accept()});
 await p.goto(url);await p.waitForSelector('.hero');
 const click=name=>p.getByRole('button',{name,exact:true}).first().click();
 
 const prior=await p.evaluate(()=>JSON.stringify(S.site.trials));
 await click('Explore simulation');
 if(process.env.SIM_SHOT)await p.screenshot({path:process.env.SIM_SHOT});
 await p.getByLabel('Prospective study').selectOption({index:1});await click('Run simulation');
 await p.getByText('Missed follow-up windows',{exact:true}).waitFor();
 await click('Backtest');await click('Reveal next 8 weeks');
 await p.getByRole('slider').press('ArrowLeft');
 await p.getByText('Reveal next 8 weeks',{exact:true}).waitFor();
 await click('Schedule');
 await p.getByLabel('Day offsets from the day after enrollment').fill('0, 14, 28');
 await click('Apply and replay');
 await click('Visit ledger');
 const [ledger]=await Promise.all([p.waitForEvent('download'),click('Export visible history')]);
 const report=JSON.parse(fs.readFileSync(await ledger.path(),'utf8'));
 if(report.events.some(e=>e.date>report.cutoff)||report.plans[0].offsets.length!==3)throw Error('simulation cutoff');
 await p.waitForFunction(()=>!dirty);
 await p.reload();await p.waitForSelector('.hero');
 if(!await p.evaluate(prior=>prior===JSON.stringify(S.site.trials)&&S.site.sim18.cut===39,prior))throw Error('sandbox isolation');
 await click('Review feasibility →');
 console.log(await p.locator('.hero').innerText());
 await p.evaluate(()=>{
   const r=currentRequest(), plan=datedRun(r,r.ask);
   const week=plan.peak.date;
   const absent=datedRun(r,r.ask,{week,away:S.site.staff[0].id});
   if(absent.weeks.filter(x=>x.absent).length!==1)throw Error('absence');
   const c={text:'two checks',checks:[{field:'age',op:'>=',value:18},{field:'bmi',op:'<',value:30}]};
   if(ruleOn(c,{age:22},{},r).s!=='unknown')throw Error('partial evidence');
   const t={log:[]};bumpLog(t,'screened',1);if(t.log[0].agreed!==0)throw Error('false consent');
 });
 await click('Compare dated scenarios');
 await p.getByLabel('Participants',{exact:true}).fill('3');
 await p.getByLabel('Start delay',{exact:true}).fill('2');
 await p.getByPlaceholder('Automatic, or 0, 7, 28, 56').fill('0, 7, 28, 56');
 await click('Compare scenario');
 await p.locator('.weekbar').first().click();
 await click('Use preview in review');
 if(await p.getByLabel('Proposed enrollment',{exact:true}).inputValue()!=='3')throw Error('scenario');

 await p.getByLabel('Proposed enrollment',{exact:true}).fill('3');await p.getByLabel('Internal rationale',{exact:true}).fill('private');await p.locator('#signoff').check();await click('Record reply');
 if(!await p.locator('.checks input').first().isVisible())throw Error('missing review gate');
 await p.locator('.checks input').evaluateAll(xs=>xs.forEach(x=>x.click()));await p.locator('#signoff').check();
 const [file]=await Promise.all([p.waitForEvent('download'),click('Save draft as text')]);
 const reply=fs.readFileSync(await file.path(),'utf8');
 if(reply.includes('private')||!reply.includes('3 participants'))throw Error('export');
 await click('Record reply');await p.waitForSelector('pre');await p.reload();await click('Feasibility');
 await click('The sponsor said yes: add it as a trial');await p.waitForFunction(()=>S.stop===5&&!dirty);
 await p.reload();await p.waitForSelector('.hero');if(await p.evaluate(()=>S.site.trials.filter(t=>t.requestId).length)!==1)throw Error('acceptance');
 await p.evaluate(async()=>{
   const id=S.site.id, r=S.site.requests[0];
   const t=S.site.trials.find(t=>t.requestId===r.id);
   if(t.start!=='2027-03-15'||t.visitOffsets.length!==4||r.decision.basis.calendar.weeks.reduce((s,w)=>s+w.visits,0)!==12)throw Error('calendar handoff');
   accept(r);
   if(S.site.trials.filter(t=>t.requestId).length!==1)throw Error('duplicate');
   S.site.name='Rapid edit';save();await loadSite('millbrook');
   if((await api('/api/site/'+id)).name!=='Rapid edit'||S.site.name==='Rapid edit')throw Error('cross-site write');
   const original=datedRun, calls=[];
   try{
     datedRun=(r,n)=>{calls.push(n);return {missed:n>40?1:0}};
     if(planLimit(currentRequest(),41)>40||!calls.includes(41))throw Error('planner truncated');
   } finally {datedRun=original}
 });
 for(let id of ['millbrook','northgate','harbourview']){
  await p.evaluate(id=>loadSite(id),id);for(let i of [6,1,2,3,4,5,0,-1,7,8,9,10])await p.evaluate(i=>go(i),i);
 }
 await p.evaluate(()=>newRequest());await click('✦ Example questionnaire');await click('Read it');await p.waitForFunction(()=>S.draft.d.name);await click('Add request');await p.waitForFunction(()=>S.stop===7&&currentRequest().sourceText&&!dirty);console.log('Request parsed and saved'); await click('Protocol table');await click('Try example protocol');
 await p.getByLabel('Version label').waitFor();
 if(process.env.TABLE_SHOT)await p.screenshot({path:process.env.TABLE_SHOT});
 await click('Apply reviewed schedule');
 await p.getByText('Confirm your review and label this revision.').waitFor();
 await p.getByRole('checkbox').check();await click('Apply reviewed schedule');
 await p.waitForFunction(()=>S.stop===8&&!dirty);
 await p.evaluate(()=>{
    const r=currentRequest(),f=datedRun(r,3);
    if(!r.protocol||f.offsets.join(',')!=='0,14,28,56'||f.weeks.reduce((n,w)=>n+w.visits,0)!==12)throw Error('schedule handoff');
    const p=Lab.templates({...S.site,trials:[r]})[0];
    if(Lab.visit(p,0).tasks.length!==3||Lab.visit(p,2).late!==3)throw Error('lab template');
 });
 await click('Simulation lab');
 await p.getByLabel('Prospective study').selectOption({index:1});await click('Run simulation');await click('Schedule');
 const opt=p.locator('.lab18 .deskpanel select').filter({has:p.locator('option',{hasText:'Proposed ·'})}).last();await opt.selectOption({index:(await opt.locator('option').count())-1},{timeout:1500});
 await p.getByText('Reviewed protocol · Fictional example').waitFor();
 await p.reload();await p.waitForSelector('.hero');
 await click('Protocol');await p.getByText('Reviewed schedule · revision 1').waitFor();
 await click('Try example amendment');await p.getByLabel('Version label').waitFor();
 await click('Preview amendment impact');await p.getByText(/tightened/).first().waitFor();
 const [exported20]=await Promise.all([p.waitForEvent('download'),click('Export comparison')]);
 const report20=fs.readFileSync(await exported20.path(),'utf8');console.log(report20.slice(0,500));
 if(!report20.includes('Requested +')||report20.split('tightened').length!==3||!report20.includes('Spirometry lab'))throw Error('incomplete export');
 await p.getByRole('checkbox').check();await click('Apply reviewed schedule');
 await p.waitForFunction(()=>S.stop===8&&!dirty);await click('Amend');
 await p.getByText(/tightened/).first().waitFor();
 await click('Calendar');await click('Peak conflict');await click('Next conflict');
 await p.getByLabel('Calendar scenario').selectOption({index:0});
 await p.locator('.block20').first().waitFor();
 await p.evaluate(()=>{
   const f=datedRun(currentRequest(),12,{},true);
   for(const w of f.weeks){
     const booked=w.office.flatMap(x=>x.blocks).reduce((s,b)=>s+b.slots/2,0)+w.appointments.reduce((s,a)=>s+(a.date?a.hours:0),0);
     if(booked+w.after!==w.deskHours+w.clinicHours)throw Error('unbalanced calendar '+w.date);
   }
 });
 await click('Procedures');await click('+ New procedure');await p.getByLabel('Procedure name').fill('Site test');
 await click('Save procedure');await p.waitForFunction(()=>S.site.procedures?.['Site test']&&!dirty);
 await p.reload();await p.waitForSelector('.hero');await click('Procedures');await click('Site test');
 await click('Implement');
 await p.getByLabel('Ongoing study').selectOption({label:'LUMEN-2'});
 const log21=await p.evaluate(()=>JSON.stringify(S.site.trials.map(t=>t.log)));
 await click('Preview implementation');
 await p.getByText(/Unpriced/).first().waitFor();
 console.log((await p.locator('body').innerText()).slice(-1950));
 await p.getByText('6 additional',{exact:true}).waitFor();
 await p.getByLabel('Additional enrollments').fill('2');
 await p.getByLabel('Low hourly rate').fill('30');await click('Preview implementation');
 await p.getByText(/Supply both ordered/).waitFor();
 for(const [name,v] of [['Low hourly rate','30'],['High hourly rate','60'],['Currency code','USD'],['Rate source or assumption','Example only']])await p.getByLabel(name).fill(v);
 await click('Preview implementation');
 await p.getByText(/Indicative labour change/).waitFor();
 await p.getByLabel(/I reviewed the projected/).check();await click('Save implementation plan');
 await p.getByText(/Saved planning snapshot/i).waitFor();
 await p.reload();await p.waitForSelector('.hero');await click('Implement');
 await p.getByLabel('Ongoing study').selectOption({label:'LUMEN-2'});
 if(log21!==await p.evaluate(()=>JSON.stringify(S.site.trials.map(t=>t.log))))throw Error('history changed');
 await p.evaluate(()=>{
   const t=S.site.trials.find(t=>t.name==='LUMEN-2'),c=t.transition;
   const a=test21(t,c),b=test21(t,null);
   if(c.planTarget!==4||t.target!==8||a.training!==c.team.length||!a.consent)throw Error('implementation demand');
   for(const v of a.visits){
     if(v.nominal<c.date&&v.tasks.includes('Extra ECG'))throw Error('retroactive procedure');
     if(v.tasks.includes('Extra ECG')&&v.date&&v.date<c.date)throw Error('premature visit');
     if(v.reconsent&&!v.date&&a.visits.some(x=>x.id===v.id&&x.nominal>=c.date&&x.date))throw Error('consent bypass');
   }
   if(b.training||b.consent)throw Error('baseline changed');
 });
 const [export21]=await Promise.all([p.waitForEvent('download'),click('Export implementation report')]);
 const text21=fs.readFileSync(await export21.path(),'utf8');
 if(!text21.includes('Study planning total 4')||!text21.includes('Example only')||!text21.includes('6 additional'))throw Error('implementation export');
 await click('View implementation calendar');
 await p.getByText('Operational calendar').first().waitFor();
 await click('Implement');await click('Withdraw simulated plan');await p.getByText('Plan the transition').waitFor();
 await p.getByText('Import a replacement schedule').click();await click('Try example amendment');
 await p.getByLabel('Version label').waitFor();await p.locator('.protocol19 input[type=checkbox]').check();
 await click('Use in implementation plan');await click('Preview implementation');
 await p.getByText(/Unpriced/).first().waitFor();
 await click('Capacity');
 await p.getByText('Eight-week site outlook').waitFor();
 console.log((await p.locator('body').innerText()).slice(0,900));
 await p.getByLabel('Stated starts').fill('20');await p.getByLabel('Statement source').fill('Demo');
 await p.getByText(/stated starts are unsupported/).waitFor();await click('Save statement');
 await p.waitForFunction(()=>S.site.claims22?.[S.site.today]?.n===20&&!dirty);
 const [download22]=await Promise.all([p.waitForEvent('download'),click('Export site comparison')]);
 if(!fs.readFileSync(await download22.path(),'utf8').includes('Stated starts 20'))throw Error('site export');
 await p.reload();await p.waitForSelector('.hero');await click('Capacity');
 if(await p.getByLabel('Stated starts').inputValue()!=='20')throw Error('lost statement');
 await p.getByLabel('Synthetic pledge').fill('7');await p.getByLabel(/Coordinator away/).check();await click('Rebuild history');
 await click('Reveal withheld outcome');await p.getByText(/Synthetic pledge 7/).waitFor();await p.getByText(/Absolute error ·/).waitFor();
 await p.getByLabel('Forecast after week').selectOption('48');await click('Rebuild history');
 await click('Reveal withheld outcome');
 await p.evaluate(()=>{
   const before=JSON.stringify(S.site);const x=local22(S.site);
   if(x.fit>x.planned||!x.rows||before!==JSON.stringify(S.site))throw Error('calendar handoff');
 });
 await p.evaluate(async()=>{await newSite(false);go(6);go(7);newRequest()});
 await click('✦ Example questionnaire').catch(()=>{});
 console.log('errors',errors.length);if(errors.length)throw errors[0];
 }finally{if(b)await b.close();app.kill()}
})();


