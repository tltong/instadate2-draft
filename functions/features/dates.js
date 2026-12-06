'use strict';
const {id,need,optional,str}=require('../shared/errors');
const {accounts,drafts,eligible,profiles,requireComplete,requireEligible}=require('./accounts');
const {blocked}=require('./lifecycle');
const P=require('./date-policy');
const hostDate=(u,d)=>P.hostDates(u)+'/'+d;
function feature(store,places,media,life,clock){
 const hostInfo=async (u,d)=>{
   const p=await store.get(profiles(d.hostUid));
   if(!p||p.hidden)return {displayName:p?.hidden?'Profile unavailable':'Deleted account',photo:false};
   return {displayName:p.displayName,photo:!!p.photos?.[0]};
 };
 async function authorized(t,u,d,needHost=false){
   const v=await t.get(P.datePath(d));need(v,'not-found','Date not found.');
   const host=v.hostUid===u;
   const p=host?null:await t.get(P.pair(d,u));
   need(host||(!needHost&&p),'not-found','Date not found.');
   return {v,host,p};
 }
 async function userDate(u,d,own=false){
   const {v,host,p}=await authorized(store,u,d,own);
   const data={...P.visible(v,d,await hostInfo(u,v),p?.status??null),hostUid:v.hostUid, state:v.state,locked:v.locked,
     cutoff:P.cutoff(v),selectedGuest:host?v.selectedGuest:null,viewerIsHost:host,applicationCount:host?v.applicationCount:undefined};
   if(!host&&['confirmed','completed','cancelled'].includes(v.state)&&v.selectedGuest!==u&&p?.status==='applied')data.status='closed';
   // Strip private venue data from all non-participant Discovery views.
   // Existing histories remain readable; a block/suspension can still prevent revealing a venue anew.
   if(host||v.selectedGuest===u&&['accepted','confirmed','completed'].includes(v.state)&&!await blocked(store,u,v.hostUid)){
     data.placeId=v.placeId;
     try{data.venue=await places.venueForGuest(v.placeId);}catch{data.venue=null;}
   }
   return Object.fromEntries(Object.entries(data).filter(([,v])=>v!==undefined));
 }
 async function resolve(u,input){
   const d=P.normalize(input,clock());
   const p=await store.get(profiles(u));
   need(p?.country===d.country,'invalid-argument','Use your profile country.');
   const place=await places.resolveVenueForDate(u,{placeId:d.placeId});
   need(place.placeId===d.placeId&&place.country===d.country,'invalid-argument','The venue does not match the country.');
   if(place.timeZone)need(place.timeZone===d.timeZone,'invalid-argument','Use the venue time zone.');
   return d;
 }
 async function listRefs(u,kind,before){
   const rows=await store.list(kind==='host'?P.hostDates(u):P.related(u),{
     order:[['__name__','asc']],...(before?{after:[id(before)]}:{}),limit:25});
   const dates=[];
   for(const row of rows){try{dates.push(await userDate(u,row.id,kind==='host'));}catch(e){if(e.code!=='not-found')throw e;}}
   return {dates,next:rows.length===25?rows.at(-1).id:null};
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
 return {
   async createDate(u,{requestId,date}){
     requireComplete(await store.get(accounts(u)),clock());
     const rid=id(requestId),command='dateCreates/'+u+'/requests/'+rid;
     const existing=await store.get(command);if(existing)return {dateId:existing.dateId};
     const d=await resolve(u,date),dateId=id(crypto.randomUUID());
     return store.atomic(async t=>{
       requireComplete(await t.get(accounts(u)),clock());
       const prior=await t.get(command);if(prior)return {dateId:prior.dateId};
       const now=clock();need(now<P.cutoff(d),'failed-precondition','This date is too soon.');
       t.set(P.datePath(dateId),{...d,hostUid:u,state:'active',locked:false,selectedGuest:null,applicationCount:0,
         sequence:0,createdAt:now,updatedAt:now,dueAt:P.cutoff(d)});
       t.set(hostDate(u,dateId),{at:now});t.set(command,{dateId,at:now});return {dateId};
     });
   },
   getMyDate:(u,{dateId})=>userDate(u,id(dateId),true),
   getMyRelatedDate:(u,{dateId})=>userDate(u,id(dateId)),
   listMyDates:(u,{before})=>listRefs(u,'host',before),
   listMyInteractions:(u,{before})=>listRefs(u,'guest',before),
   async listDateApplicants(u,{dateId,before}){
      const {v}=await authorized(store,u,id(dateId),true);
      const rows=await store.list(P.pairs(dateId),{order:[['__name__','asc']],...(before?{after:[id(before)]}:{}),limit:50});
      const items=[];
      for(const r of rows){
        if(await blocked(store,u,r.id))continue;
        const profile=await store.get(profiles(r.id));
        const status=['confirmed','completed','cancelled'].includes(v.state)&&v.selectedGuest!==r.id&&r.data.status==='applied'?'closed':r.data.status;
        items.push({guestId:r.id,status,displayName:profile?.displayName??'Deleted account'});
      }
      return {items,next:rows.length===50?rows.at(-1).id:null};
   },
   async getApplicantProfile(u,{dateId,guestId}){
     await authorized(store,u,id(dateId),true);
     const g=id(guestId);requireComplete(await store.get(accounts(u)),clock());
     need(await store.get(P.pair(dateId,g))&&!await blocked(store,u,g),'not-found','Profile unavailable.');
     const p=await store.get(profiles(g));need(p&&!p.hidden,'not-found','Profile unavailable.');return {...p,photos:p.photos.map((_,i)=>i)};
   },
   async updateMyDate(u,{dateId,date}){
     const d=id(dateId);requireComplete(await store.get(accounts(u)),clock());
     await authorized(store,u,d,true);
     const fields=await resolve(u,date);
     return store.atomic(async t=>{
       requireComplete(await t.get(accounts(u)),clock());
       const {v}=await authorized(t,u,d,true);
       need(P.isOpen(v)&&!v.locked&&clock()<P.cutoff(v),'failed-precondition','This date is locked for editing.');
       t.set(P.datePath(d),{...v,...fields,updatedAt:clock(),dueAt:P.cutoff(fields)});return {ok:true};
     });
   },
   cancelDate:life.cancelDate,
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
   async getDateProfilePhoto(u,{dateId,index=0,guestId}){
     const d=id(dateId),v=await store.get(P.datePath(d)),now=clock();
     need(v&&Number.isInteger(index)&&index>=0&&index<3,'not-found','Photo unavailable.');
     let target=v.hostUid;
     if(guestId){
       target=id(guestId);need(v.hostUid===u&&await store.get(P.pair(d,target))&&!await blocked(store,u,target),'not-found','Photo unavailable.');
     }else if(v.hostUid!==u) {
       const {a,gender,windows}=await discoveryContext(u,v.startsAt,v.startsAt);
       const relationship=await store.get(P.pair(d,u));
       const allowed=relationship&&!await blocked(store,u,v.hostUid)||await viewable(u,v,now,a,gender,windows);
       need(allowed,'not-found','Photo unavailable.');
     }
     const p=await store.get(profiles(target));need(p&&!p.hidden&&p.photos?.[index],'not-found','Photo unavailable.');
     return media.read(target,p.photos[index]);
   }
 };
}
module.exports={feature};
