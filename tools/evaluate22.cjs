// Offline only. Fit on earlier cuts, calibrate on separate trajectories, freeze before testing.
const C=require('../throughline/static/capacity'),fs=require('fs'),path=require('path');
const sites=['harbourview','millbrook','northgate'].map(x=>require('../throughline/scenarios/'+x+'.json'));
function rows(ids,start,n,cuts,away=null){
 const out=[];
 for(const i of ids)for(let j=0;j<n;j++){
   const seed=start+i*1000+j;
   const {site,plans,history,truth}=C.generate(sites[i],seed,Math.max(...cuts)+8,away);
   for(const cut of cuts){
     const z=C.inputs(site,plans,history.slice(0,cut));
     out.push({site:site.name,seed,cut,...z,y:truth.slice(cut,cut+8).reduce((a,b)=>a+b,0)});
   }
 }
 return out;
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const fit=rows([0,1],100,48,[24,32,40,48]).filter(r=>r.x);
const model={train:fit.map(r=>[r.x,r.y]),sd:fit[0].x.map((_,i)=>{
 const m=mean(fit.map(r=>r.x[i]));return Math.sqrt(mean(fit.map(r=>(r.x[i]-m)**2)))||1;
})};
const cal=rows([0,1],300,24,[56]).filter(r=>r.x);
const errors=cal.map(r=>Math.abs(C.predict(r,model).mid-r.y)).sort((a,b)=>a-b);
model.radius=errors[Math.min(errors.length-1,Math.ceil(.8*(errors.length+1))-1)];
const groups=[
 ['Later weeks · same histories',rows([0,1],100,48,[72])],
 ['New histories · familiar sites',rows([0,1],500,48,[72])],
 ['New institution · Northgate',rows([2],700,96,[72])],
 ['Stress control · all sites',rows([0,1,2],4000,24,[72])],
 ['Coordinator away · all sites',rows([0,1,2],4000,24,[72],72)]
];
const round=x=>Math.round(x*100)/100;
const stats=groups.map(([name,all])=>{
 const r=all.filter(x=>x.x);
 for(const x of r)Object.assign(x,C.predict(x,model));
 const avg=f=>round(mean(r.map(f))),mae=k=>avg(x=>Math.abs(x[k]-x.y));
 return {name,total:all.length,n:r.length,observed:avg(x=>x.y),short:mae('short'),long:mae('long'),raw:mae('raw'),mae:mae('mid'),
   bias:avg(x=>x.mid-x.y),coverage:avg(x=>100*Number(x.low<=x.y&&x.high>=x.y)),width:avg(x=>x.high-x.low),clipped:r.filter(x=>x.raw>x.space).length};
});
console.table(stats);
console.log('training',fit.length,'calibration',cal.length,'radius',model.radius);
const dest=path.join(__dirname,'../throughline/static/evidence22.js');
fs.writeFileSync(dest,'const Evidence22='+JSON.stringify({model,stats,cal:cal.length})+';\n');
const fields=['site','seed','cut','reported','space','missed','short','long','raw','low','mid','high','y'];
fs.writeFileSync(path.join(__dirname,'../docs/holdout22.csv'),['group,'+fields.join(','),...groups.flatMap(([name,all])=>all.map(r=>[name,...fields.map(k=>r[k])].join(',')))].join('\n'));

