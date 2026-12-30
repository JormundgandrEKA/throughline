// Offline synthetic benchmark. Fixed design, no local site data or network.
const fs=require('node:fs'),path=require('node:path'), L=require('../throughline/static/sim.js');
const sites=['harbourview','millbrook','northgate'].map(k=>require('../throughline/scenarios/'+k+'.json'));
function rows(start,num){
 const out=[];
 for(let seed=start;seed<start+num;seed++)for(const site of sites){
   const plans=L.templates(site);
   const events=L.simulate(site,{seed,loss:[.018,.09,.218][seed%3],volume:[.65,1,1.4][(seed>>2)%3]});
   for(const cut of [16,24,32,40,48,56,64]){
     const x=L.features(events,cut,plans), y=L.summary(events,cut,cut+8).Enrolled||0;
     const left=plans.reduce((s,p)=>s+p.target,0)-(L.summary(events,0,cut).Enrolled||0);
     if(left>0)out.push({site:site.id,seed,x,y,left});
   }
 }
 return out;
}
function train(rows){
 const keys=rows[0].x.map((_,i)=>i);
 const m=keys.map(i=>[...keys.map(j=>rows.reduce((s,r)=>s+r.x[i]*r.x[j],0)+(i===j&&i?10:0)),rows.reduce((s,r)=>s+r.x[i]*r.y,0)]);
 for(const i of keys){
   const divisor=m[i][i];m[i]=m[i].map(x=>x/divisor);
   for(const j of keys)if(j!==i){const factor=m[j][i];m[j]=m[j].map((v,k)=>v-factor*m[i][k]);}
 }
 return m.map(r=>r.at(-1));
}
const training=rows(1000,60),weights=train(training);
const test=rows(9000,30);
function metrics(rows){
 const mae=fn=>rows.reduce((s,r)=>s+Math.abs(Math.min(r.left,fn(r.x))-r.y),0)/rows.length;
 return {n:rows.length,recent:mae(x=>x[1]),long:mae(x=>x[2]),ridge:mae(x=>L.predict(x,weights))};
}
const model={weights,training:training.length,test:metrics(test),profiles:sites.map(s=>({name:s.short,...metrics(test.filter(r=>r.site===s.id))}))};
console.log(model);
fs.writeFileSync(path.resolve(__dirname,'../throughline/static/benchmark.js'),'const BENCH='+JSON.stringify(model)+';\n');
