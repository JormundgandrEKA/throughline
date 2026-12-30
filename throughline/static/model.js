'use strict';
// Calendar days are integers. Never advance local midnight across DST.
const dayIndex = isoDate => Math.floor(Date.parse(isoDate+'T00:00:00Z')/86400000);
const dayText = day => new Date(day*86400000).toISOString().slice(0,10);
const mondayOf = day => day-((day+3)%7+7)%7;
const compactRange = (l,u) => l===u?String(l):l+'–'+u;
function overlap(intervals) {
  if(!intervals.length)return [0,1];
  if(intervals.some(([a,b])=>!Number.isFinite(a+b)||a<0||b>1||a>b))throw Error('Invalid proportion');
  return [Math.max(0,1-intervals.reduce((n,[l])=>n+1-l,0)), Math.min(...intervals.map(x=>x[1]))];
}
// A projected list is one joint event. Other marginal assumptions are
// intersected with that event using bounds, never multiplied together.
function recruitment(r,pool,pop,competition,consent,screenPass){
  const active=r.criteria.filter(c=>!c.off);
  const people=[...new Map((pool?.people||[]).filter(p=>inPool(p,r)&&p.id).map(p=>[p.id,p])).values()];
  const counts=[], intervals=[], grouped=[], steps=[];
  let status=people.map(()=>1), bounds=[0,1];
  for(const c of active){
    const ri=rateInfo(c);
    const states=people.map(p=>ruleOn(c,p,pool,r).s);
    const pass=states.filter(s=>s==='pass').length,fail=states.filter(s=>s==='fail').length;
    const manual=ri.src==='count'||ri.src==='you';
    const useList=!manual&&people.length>=8&&pass+fail>0;
    const item={text:c.text,pass,fail,unknown:people.length-pass-fail,source:useList?'Joint fictional list':ri.label,
      assumption:useList?null:ri.rate,limits:c.limits||[],direction:c.excl?'Exclusion':'Inclusion'};
    counts.push(item);
    if(useList){
      grouped.push(c.text);
      status=status.map((v,i)=>v===0||states[i]==='fail'?0:v===1&&states[i]==='pass'?1:-1);
    }else intervals.push([ri.rate,ri.rate]);
    const joint=grouped.length?[[status.filter(x=>x===1).length/people.length,status.filter(x=>x!==0).length/people.length]]:[];
    bounds=overlap([...intervals,...joint]);
    steps.push({...item,lo:bounds[0],hi:bounds[1]});
  }
  const net=pop*consent*screenPass/(1+competition);
  const low=Math.floor(net*bounds[0]+1e-9),high=Math.max(0,Math.ceil(net*bounds[1]-1e-9));
  return {bounds,low,high,mid:net*(bounds[0]+bounds[1])/2,steps,counts,listN:people.length,
    grouped:grouped.length,consent,screenPass,competition,pop};
}

// Visits at nominal offsets, screens before starts. Rounding cumulative totals
// avoids adding one failed screen to every small cohort.
function calendarInputs(r,target,clock,pass,settings={}){
  const begin=mondayOf(dayIndex(clock)), start=dayIndex(r.start)+7*(settings.shift||0);
  const duration=Math.max(1,Math.round(r.months*30.4375));
  if(!Number.isFinite(begin+start+duration)||!Number.isFinite(pass)||!Number.isFinite(r.visits_per_month)||r.visits_per_month<0)return null;
  const offsets=settings.offsets?.length?settings.offsets:Array.from(
    {length:Math.min(400,Math.ceil((r.treatment_months||12)*r.visits_per_month))},
    (_,i)=>Math.round(i*30.4375/r.visits_per_month));
  const startup=Math.min(settings.startupWeeks??GUIDE.startupWeeks,Math.max(0,Math.floor((mondayOf(start)-begin)/7)));
  const last=start+duration-1+(offsets.at(-1)||0);
  const wanted=Math.max(1,1+Math.floor((last-begin)/7));
  const weeks=Array.from({length:Math.min(260,wanted)},(_,i)=>{
    const day=begin+i*7;
    const phase=day<mondayOf(start)?day>=mondayOf(start)-7*startup?'Start-up':null:day<start+duration?'Enrolling':'Follow-up';
    return {date:dayText(day),visits:0,screened:0,enrolled:0,phase};
  });
  const add=(day,key,n)=>{const w=weeks[Math.floor((day-begin)/7)];if(w)w[key]+=n;};
  if(pass<=0||target/pass>5000||target>500||target<0||!Number.isInteger(target)||start<begin||!Number.isFinite(last)||duration>3653)return null;
  for(let i=0;i<target;i++){
    const when=start+Math.floor((i+0.5)*duration/target);
    add(when,'enrolled',1);
    add(Math.max(begin,when-7),'screened',Math.ceil((i+1)/pass)-Math.ceil(i/pass));
    for(const offset of offsets)add(when+offset,'visits',1);
  }
  return {weeks,startup,start:dayText(start),offsets,truncated:wanted>weeks.length||(!settings.offsets?.length&&(r.treatment_months||12)*r.visits_per_month>400)};
}
