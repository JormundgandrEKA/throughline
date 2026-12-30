const assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const C=require('../throughline/static/capacity');
const E=JSON.parse(fs.readFileSync(path.join(__dirname,'../throughline/static/evidence22.js'),'utf8').split('=')[1].trim().slice(0,-1));
for(const name of ['harbourview','millbrook','northgate']){
 const base=require('../throughline/scenarios/'+name+'.json');
 const snap=JSON.stringify(base);
 const full=C.generate(base,8124,80),short=C.generate(base,8124,72),stress=C.generate(base,8124,80,72);
 assert.deepEqual(full.history.slice(0,72),short.history);
 assert.deepEqual(full.history.slice(0,72),stress.history.slice(0,72));
 assert.deepEqual(full.truth.slice(0,72),stress.truth.slice(0,72));
 assert.equal(JSON.stringify(base),snap);
 const input=C.inputs(short.site,short.plans,short.history);
 assert(input);
 assert.equal(C.inputs(short.site,short.plans,Array(24).fill(null)),null);
 const zeros=Array(24).fill({paused:false,rival:false,enrolled:0,referrals:0,screens:0,misses:0,visits:[]});
 assert.equal(C.inputs(short.site,short.plans,zeros).long,0);
 const p=C.predict(input,E.model);
 assert(p.low<=p.mid&&p.high>=p.mid&&p.high<=input.space);
 assert.equal(C.predict({...input,space:0},E.model).high,0);
}
const csv=fs.readFileSync(path.join(__dirname,'../docs/holdout22.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(x=>x.split(','));
for(const g of E.stats){
 const records=csv.filter(r=>r[0]===g.name&&r[11]!=='');
 assert.equal(records.length,g.n);
 const avg=f=>Math.round(records.reduce((s,r)=>s+f(r),0)*100/g.n)/100;
 assert.equal(avg(r=>Math.abs(r[11]-r[13])),g.mae);
 assert.equal(avg(r=>Math.abs(r[8]-r[13])),g.long);
 assert.equal(avg(r=>100*(+r[10]<=+r[13]&&+r[13]<=+r[12])),g.coverage);
}
console.log('Prefix isolation, paired absences, reporting gaps, bounds and withheld metrics passed.');

