const assert=require('node:assert/strict'),L=require('../throughline/static/sim');
for(const name of ['harbourview','millbrook','northgate']){
 const site=require('../throughline/scenarios/'+name+'.json');
 const plans=L.templates(site),events=L.simulate(site);
 assert.deepEqual(events,L.simulate(site));
 assert.notDeepEqual(events,L.simulate(site,{seed:19}));
 const cut=40;
 assert.deepEqual(events.filter(e=>e.day<cut*7),L.simulate(site,{},cut));
 assert.deepEqual(L.features(events,cut,plans),L.features(events.filter(e=>e.day<cut*7),cut,plans));
 const taken=new Set(),joined=new Set(),seen=new Set();
 for(const e of events){
   if(e.type==='Referral'){assert(!seen.has(e.id));seen.add(e.id)}
   if(e.type==='Enrolled'){assert(!joined.has(e.id));joined.add(e.id)}
   if(e.type==='Visit')assert(joined.has(e.id));
   if(e.officeBlock){
     const t=e.officeBlock;
     for(let i=0;i<t.slots;i++){
       const key=[e.day,t.at+i,t.lead].join('/');
       assert(!taken.has(key),key);taken.add(key);
     }
   }
   if(!e.lead)continue;
   assert(e.day>=e.earliest&&e.day<=e.latest&&e.day%7<5);
   for(const t of e.parts)for(const [who,slots,start] of [[t.pi,t.piSlots,t.clinical],[t.lead,t.slots,t.at],[t.unit,t.duration,t.clinical]]){if(!who)continue;
     for(let i=0;i<slots;i++){
       const key=[e.day,start+i,who].join('/');
       assert(!taken.has(key),key);taken.add(key);
     }
   }
 }
 const without=L.simulate(site,{absent:site.staff[0].id,week:39});
 assert(!without.some(e=>Math.floor(e.day/7)===39&&[e.lead,e.pi].includes(site.staff[0].name)));
 const x=L.summary(events,0,78);
 assert.equal(x.Screened,x.Enrolled+x['Screen failure']);
 assert((x.Completed||0)+(x.Withdrew||0)<=x.Enrolled);
 console.log(name,x.Enrolled,x.Visit,x['Window missed']);
}
const staff=[{id:'a',name:'A',hours:40,research_share:1,role:'Coordinator'},{id:'b',name:'B',hours:40,research_share:1,role:'Investigator'}];
assert.equal(L.calendar(staff,{},new Set())(1,'Routine',3).reason,'Exam rooms');
assert.equal(L.calendar(staff,{'Exam rooms':1},new Set())(1,'ECG',3).reason,'Qualified staff');
console.log('Determinism, timeline cutoff, visit dependencies, capacity, leave and room checks passed.');
