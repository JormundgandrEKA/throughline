'use strict';
const Capacity22=(()=>{
 const L=typeof module!=='undefined'?require('./sim'):Lab;
 const O=typeof module!=='undefined'?require('./operations'):Ops;
 function generate(base,seed,weeks=80,absenceFrom=null){
   const site=structuredClone(base),rand=(...k)=>L.draw(seed,...k);
   for(const p of site.staff)p.research_share=Math.min(1,p.research_share*(.65+.7*rand('share',p.id)));
   const plans=L.templates(site);
   for(const p of plans){p.target=200;p.open=Math.min(12,p.open);}
   const flags=Array.from({length:weeks},(_,w)=>({
     paused:rand('stop',Math.floor(w/2))<.07,
     rival:rand('rival',Math.floor(w/10))<.35,
     missing:rand('missing',w)<.06+.19*rand('reporting')||rand('gap',Math.floor(w/3))<.04
   }));
   const cfg={plans,seed,loss:.03+.18*rand('loss'),volume:.5+1.35*rand('volume'),
    intake:(p,w)=>flags[w].paused?0:(flags[w].rival?.56:1)*(w>=56&&rand('shock')<.28?.55:1)};
   const away=absenceFrom==null?null:site.staff.filter(p=>p.role==='Coordinator'&&p.certs?.includes('Consent'))
     .sort((a,b)=>b.hours*b.research_share-a.hours*a.research_share)[0];
   if(away)cfg.onLeave=(p,w)=>p.id===away.id&&w>=absenceFrom;
   const events=L.simulate(site,cfg,weeks);
   if(away)site.staff=site.staff.filter(p=>p.id!==away.id);
   const history=flags.map(({paused,rival,missing})=>missing?null:{paused,rival,enrolled:0,referrals:0,screens:0,misses:0,visits:[]});
   const truth=flags.map(()=>0);
   for(const e of events){
     const w=Math.floor(e.day/7),r=history[w];
     if(e.type==='Enrolled')truth[w]++;
     if(!r)continue;
     if(e.type==='Enrolled')r.enrolled++;
     if(e.type==='Referral')r.referrals++;
     if(e.type==='Screened')r.screens++;
     if(e.type==='Window missed')r.misses++;
     if(e.type==='Visit')r.visits.push(e.parts.map(t=>({procedure:t.procedure,minutes:t.minutes,name:t.name})));
   }
   return {site,plans,history,truth,away:away?.name};
 }
 const sum=(rows,key)=>rows.reduce((s,r)=>s+r[key],0);
 function slots(site,plans,history){
   const book=O.calendar(site.staff,site.facilities||{},new Set(),site);
   const recent=history.filter(Boolean).slice(-8);
   let space=0,missed=0;
   for(let w=0;w<8;w++){
     for(const p of plans)for(const [,roles,min] of O.officeTasks(site,p,w,0,8,8))book.office(w,roles,min);
     const place=tasks=>{
       for(let d=w*7;d<w*7+5;d++)if(!book(d,tasks).reason)return true;
       return false;
     };
     for(const tasks of recent[w%recent.length]?.visits||[])if(!place(tasks))missed++;
     const screens=plans.map(p=>L.visit(p,-1).tasks);
     for(let i=0;i<200&&screens.length;i++){
       const tasks=screens.shift();
       if(place(tasks)){space++;screens.push(tasks)}
     }
   }
   return {space,missed};
 }
 function inputs(site,plans,h){
   const a=h.slice(-24).filter(Boolean),b=h.slice(-8).filter(Boolean);
   if(a.length<12||b.length<3||!plans.length)return null;
   const rate=(rows,k)=>8*sum(rows,k)/rows.length;
   const {space,missed}=slots(site,plans,h);
   const x=[rate(a,'enrolled'),rate(b,'enrolled'),rate(a,'screens'),rate(a,'referrals'),rate(b,'referrals'),
     rate(a,'misses'),Math.log1p(space),plans.length,sum(b,'rival')/b.length,sum(b,'paused')/b.length];
   return {x,space,missed,reported:a.length,short:Math.round(x[1]),long:Math.round(x[0])};
 }
 function predict(input,model){
   const weights=[1.8,1,1,.7,.4,.35,.55,.45,.2,.15];
   const near=model.train.map(([x,y])=>[x.reduce((s,v,j)=>s+weights[j]*((v-input.x[j])/model.sd[j])**2,0),y])
     .sort((a,b)=>a[0]-b[0]).slice(0,21).map(r=>r[1]).sort((a,b)=>a-b);
   const raw=near[10],mid=Math.min(input.space,raw),q=model.radius||0;
   return {raw,mid,low:Math.max(0,mid-q),high:Math.min(input.space,mid+q)};
 }
 return {generate,inputs,predict};
})();
if(typeof module!=='undefined')module.exports=Capacity22;

