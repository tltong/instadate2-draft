'use strict';
const {id,need,str}=require('../../../../shared/errors');
const {accounts,drafts,eligible,profiles,requireEligible}=require('../../../accounts/onboarding/onboarding_module');
const {blocked}=require('../../../safety/safety_module');
const P=require('../../date_objects/date_objects_module');
function feature(store,clock){
 async function hostInfo(u,d){
   const p=await store.get(profiles(d.hostUid));
   if(!p||p.hidden)return {displayName:p?.hidden?'Profile unavailable':'Deleted account',photo:false};
   return {displayName:p.displayName,photo:!!p.photos?.[0]};
 }
 async function viewable(u,x,now,a,gender,windows){
   if(!x||x.hidden||!P.isOpen(x)||now>=P.cutoff(x)||x.hostUid===u)return false;
   if(gender&&!P.canJoin(gender,x.openTo))return false;
   if(windows.some(s=>P.slotConflict(x.startsAt,s)))return false;
   if(!eligible(await store.get(accounts(x.hostUid)),now)||await blocked(store,u,x.hostUid)||(await store.get(profiles(x.hostUid)))?.hidden)return false;
   return true;
 }
 async function discoveryContext(u,from,to){
   const now=clock(),a=requireEligible(await store.get(accounts(u)),now);
   const p=await store.get(profiles(u))??await store.get(drafts(u));
   const slots=await store.list('schedules/'+u+'/confirmed',{where:[['startsAt','>',from-7200000],['startsAt','<',to+7200000]],limit:501});
   need(slots.length<=500,'resource-exhausted','Choose a narrower date range.');
   return {now,a,gender:p?.gender,windows:slots.map(x=>x.data.startsAt)};
 }
 async function getDiscoverableDate(u,{dateId}){
   const d=id(dateId),v=await store.get(P.datePath(d)),now=clock();
   const {a,gender,windows}=await discoveryContext(u,v?.startsAt??now,v?.startsAt??now);
   need(await viewable(u,v,now,a,gender,windows),'not-found','Date unavailable.');
   const profile=await store.get(profiles(v.hostUid));
   need(profile&&!profile.hidden,'not-found','Date unavailable.');
   return {...P.visible(v,d,{displayName:profile.displayName,photo:!!profile.photos?.[0]},(await store.get(P.pair(d,u)))?.status??null),
     profile:{...profile,photos:profile.photos.map((_,i)=>i)}};
 }
 return {viewable,discoveryContext,getDiscoverableDate,
   async listDiscoverableDates(u,x){
     const country=str(x.country,2).toUpperCase(),city=str(x.city,100);
     need(/^[A-Z]{2}$/.test(country),'invalid-argument','Enter a two-letter country code.');
     const wall=clock()+3600000;
     const from=Math.max(wall,x.from??wall),to=x.to??wall+366*86400000;
     need(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&to>=from&&to-from<=367*86400000,'invalid-argument','Invalid date range.');
     for(const [k,valid] of [['dateType',P.TYPES],['whoPays',P.PAYS],['openTo',P.OPEN],['prestige',P.PRESTIGE]])
       if(x[k])need(valid.includes(x[k]),'invalid-argument','Invalid discovery filter.');
     const {now,a,gender,windows}=await discoveryContext(u,from,to);
     let cursor=x.after?{at:x.after.at,id:id(x.after.id)}:null,done=false;
     if(cursor)need(Number.isSafeInteger(cursor.at),'invalid-argument','Invalid cursor.');
     const items=[];
     for(let page=0;page<8&&items.length<20&&!done;page++){
       const rows=await store.list('dates',{where:[['cityKey','==',P.cityKey(country,city)],['state','in',['active','applied']],['startsAt','>=',from],['startsAt','<=',to]],order:[['startsAt','asc'],['__name__','asc']],limit:35,...(cursor?{after:[cursor.at,cursor.id]}:{})});
       if(!rows.length){done=true;break;}
       let consumed=0;
       for(const row of rows){
         const d=row.data;cursor={id:row.id,at:d.startsAt};consumed++;
         if(['dateType','whoPays','openTo','prestige'].some(k=>x[k]&&x[k]!==d[k])||!await viewable(u,d,now,a,gender,windows))continue;
         const p=await store.get(P.pair(row.id,u));
         items.push(P.visible(d,row.id,await hostInfo(u,d),p?.status??null));
         if(items.length===20)break;
       }
       if(rows.length<35&&consumed===rows.length)done=true;
     }
     return {dates:items,next:!done?cursor:null};
   },
   async getDiscoveryHostProfile(u,{dateId}){
     const date=await store.get(P.datePath(id(dateId))),now=clock();
     const {a,gender,windows}=await discoveryContext(u,date?.startsAt??now,date?.startsAt??now);
     need(await viewable(u,date,now,a,gender,windows),'not-found','Profile unavailable.');
     const p=await store.get(profiles(date.hostUid));need(p,'not-found','Profile unavailable.');
     return {...p,photos:p.photos.map((_,i)=>i)};
   },
 };
}
module.exports={feature};
