'use strict';
const {id,need,optional,str}=require('../../../../shared/errors');
const {accounts,drafts,eligible,profiles,requireComplete,requireEligible}=require('../../../accounts/onboarding/onboarding_module');
const {blocked}=require('../../../safety/safety_module');
const P={...require('../domain/date_policy'),...require('../infrastructure/date_records')};
const hostDate=(u,d)=>P.hostDates(u)+'/'+d;
function feature(store,places,media,life,clock,discovery=require('../../date_discovery/date_discovery_module').feature(store,clock)){
 const {discoveryContext,viewable}=discovery;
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
