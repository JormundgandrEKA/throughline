'use strict';
const Ops=(()=>{
 const defaults={
   Routine:[30,'','Exam rooms'],Consent:[60,'Consent','Exam rooms'],Phlebotomy:[30,'Phlebotomy','Exam rooms'],
   ECG:[30,'ECG','Exam rooms'],Spirometry:[30,'Spirometry','Spirometry lab'],
   'Chemo infusion':[120,'Chemo infusion','Infusion chairs'],
   'Physical examination':[30,'','Exam rooms'],'Vital signs':[30,'','Exam rooms'],
   'Sample shipment':[30,'IATA shipping',''],'Questionnaire':[30,'',''],
   'Data review':[30,'','']
 };
 function library(site){
   const items=Object.fromEntries(Object.entries(defaults).map(([key,[minutes,cert,facility]])=>[key,{
     minutes,cert,facility,role:'Clinical team',prep:key==='Chemo infusion'?30:0,
     notes:['Consent','Chemo infusion'].includes(key)?30:0,follow:0,pi:['Questionnaire','Sample shipment','Vital signs','Data review'].includes(key)?0:30
   }]));
   return {...items,...site.procedures};
 }
 const policy=site=>({admin:3,follow:1.5,oversight:1,startup:13,...site.office});
 function recipe(t,lib){
   const item=lib[t.procedure];
   if(!item)throw Error('Unknown procedure '+t.procedure);
   const minutes=t.minutes??item.minutes;
   return {...item,minutes,name:t.name,procedure:t.procedure,
     duration:Math.ceil(minutes/30),piSlots:Math.ceil(Math.min(minutes,item.pi)/30),before:item.prep/30,after:(item.notes+item.follow)/30};
 }
 const hours=(tasks,lib)=>tasks.reduce((s,t)=>{const x=recipe(t,lib);return s+(x.before+x.duration+x.after+x.piSlots)/2},0);
 const time=i=>String(9+Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00');
 function calendar(staff,facilities,away,site={}){
   const lib=library(site),days=['Mon','Tue','Wed','Thu','Fri'],taken=new Set(),teamCache=new Map();
   const capacity=p=>Math.min(16,Math.floor(p.hours*p.research_share*2/Math.max(1,p.days?.length||5)));
   const who=d=>{
     if(!teamCache.has(d))teamCache.set(d,staff.filter(p=>(!p.days?.length||p.days.includes(days[d%7]))&&!away.has(p.id+'@'+Math.floor(d/7))));
     return teamCache.get(d);
   };
   const key=(id,d,t)=>id+'@'+d+':'+t;
   function book(day,procedure,duration){
     if(day%7>=5)return {reason:'Weekend'};
     const tasks=(Array.isArray(procedure)?procedure:[{name:procedure,procedure,minutes:duration*30}]).map(t=>recipe(t,lib));
     if(!tasks.length)return {reason:'Empty visit'};
     const size=tasks.reduce((s,t)=>s+t.before+t.duration+t.after,0);
     if(size>16)return {reason:'Longer than a working day'};
     let reason='Qualified staff',deepest=-1;
     for(let start=0;start+size<=16;start++){
       const parts=[],holds=new Set();
       const free=(id,at,n)=>{
         for(let i=0;i<n;i++)if(taken.has(key(id,day,at+i))||holds.has(key(id,day,at+i)))return false;
         return true;
       };
       const hold=(id,at,n)=>{for(let i=0;i<n;i++)holds.add(key(id,day,at+i))};
       let at=start;
       for(const task of tasks){
         const stop=why=>{if(parts.length>=deepest){reason=why;deepest=parts.length}};
         const n=task.before+task.duration+task.after,clinical=at+task.before;
         const fac=task.facility;
         if(fac&&!facilities[fac]){stop(fac);break;}
         const lead=who(day).find(p=>(task.role==='Clinical team'?['Coordinator','Research nurse'].includes(p.role):p.role===task.role)&&
           (!task.cert||p.certs?.includes(task.cert))&&capacity(p)>=at+n&&free(p.id,at,n));
         if(!lead){stop('Qualified staff');break;}
         const pi=task.piSlots&&who(day).find(p=>p.role==='Investigator'&&capacity(p)>=clinical+task.piSlots&&free(p.id,clinical,task.piSlots));
         if(task.piSlots&&!pi){stop('Investigator overlap');break;}
         let unit=1;
         if(fac){
           while(unit<=facilities[fac]&&!free('room:'+fac+unit,clinical,task.duration))unit++;
           if(unit>facilities[fac]){stop(fac);break;}
           hold('room:'+fac+unit,clinical,task.duration);
         }
         hold(lead.id,at,n);
         if(pi)hold(pi.id,clinical,task.piSlots);
         parts.push({...task,at,clinical,slots:n,lead:lead.name,leadId:lead.id,pi:pi?.name||'',piId:pi?.id,unit:fac?fac+' '+unit:''});
         at+=n;
       }
       if(parts.length===tasks.length){
         holds.forEach(k=>taken.add(k));
         const {lead,pi,unit}=parts[0];
         return {lead,pi,unit,at:start,slots:size,parts};
       }
     }
     return {reason};
   }
   // Flexible work is placed late in the available week, in half-hour blocks.
   book.office=(week,roles,minutes,first=0,personId=null,last=week*7+4)=>{
     let left=Math.ceil(minutes/30);
     const blocks=[];
     for(const role of roles)for(let d=Math.min(last,week*7+4);d>=Math.max(first,week*7)&&left;d--){
       for(const p of who(d)){
         if(p.role!==role||personId&&p.id!==personId)continue;
         for(let i=capacity(p)-1;i>=0&&left;i--){
           const k=key(p.id,d,i);
           if(taken.has(k))continue;
           taken.add(k);left--;
           const b=blocks.at(-1);
           if(b&&b.day===d&&b.leadId===p.id&&b.at===i+1){b.at--;b.slots++;}
           else blocks.push({lead:p.name,leadId:p.id,day:d,at:i,slots:1});
         }
       }
     }
     return {blocks,missing:left/2,hours:Math.ceil(minutes/30)/2};
   };
   return book;
 }
 function officeTasks(site,plan,w,open,close,end){
   const p=policy(site),n=Math.min(open,p.startup),out=[];
   if(w>=end||w<open-n)return out;
   if(w<open&&n){
     const total=Math.ceil((plan.startup_hours??80)*2),i=w-open+n;
     out.push(['Startup',['Regulatory','Coordinator'],(Math.floor((i+1)*total/n)-Math.floor(i*total/n))*30]);
   }
   out.push(['Administration',['Data manager','Coordinator'],60*(w>=close?p.follow:p.admin)]);
   out.push(['Oversight',['Investigator'],p.oversight*60]);
   return out.filter(t=>t[2]>0);
 }
 return {calendar,library,recipe,hours,policy,time,officeTasks};
})();
if(typeof module!=='undefined')module.exports=Ops;
