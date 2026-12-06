'use strict';
const {need,id,optional}=require('../../../shared/errors');
const {datePath,pair}=require('../../dating/date_objects/date_objects_module');
const {profiles}=require('../../accounts/onboarding/onboarding_module');
const thread=(d,g)=>datePath(d)+'/threads/'+id(g);
const messages=(d,g)=>thread(d,g)+'/messages';
async function add(t,d,g,key,actor,type,{text='',photoId=null}={},now){
 const p=messages(d,g)+'/'+id(key);
 if(await t.get(p))return false;
 t.set(p,{actor,type,text:optional(text,600),photoId,at:now});return true;
}
async function authorize(db,uid,d,g) {
 const date=await db.get(datePath(d)),participant=await db.get(pair(d,g));
 need(date&&participant&&(uid===g||uid===date.hostUid),'not-found','Conversation not found.');
 return {date,participant};
}
function feature(store,media,clock){
 return {
   listDateMessages:async(u,{dateId,guestId,before})=>{
     const {date}=await authorize(store,u,dateId,guestId);
     const o={order:[['at','desc'],['__name__','desc']],limit:50};
     if(before&&Number.isSafeInteger(before.at))o.after=[before.at,id(before.id)];
     const rows=await store.list(messages(dateId,guestId),o);
     return {messages:rows.filter(r=>!r.data.hidden).map(r=>({id:r.id,...r.data,photoId:r.data.photoId?true:null})),next:rows.length===50?{id:rows.at(-1).id,at:rows.at(-1).data.at}:null,guestId,hostUid:date.hostUid};
   },
   getDateMessagePhoto:async(u,{dateId,guestId,messageId})=>{
     await authorize(store,u,dateId,guestId);const m=await store.get(messages(dateId,guestId)+'/'+id(messageId));
     need(m?.photoId&&!m.hidden,'not-found','Photo not found.');return media.read(m.actor,m.photoId);
   },
   postCompletedDateEntry:async(u,{dateId,guestId,text,photoId})=>{
     const body=optional(text,600);need(body,'invalid-argument','Write a message.');
     if(photoId){need(await media.check(u,photoId),'invalid-argument','Photo not found or unsupported.');}
     return store.atomic(async t=>{
       const {date}=await authorize(t,u,dateId,guestId);
       need(date.state==='completed'&&date.selectedGuest===guestId,'failed-precondition','Posts open only after a completed date.');
       const a=await t.get('accounts/'+id(u));need(a?.status==='active','permission-denied','Account unavailable.');
       const other=u===guestId?date.hostUid:guestId;
       const b=await t.get('accounts/'+other);
       need(b?.status==='active'&&!(await t.get('blocks/'+u+'/users/'+other))&&!(await t.get('blocks/'+other+'/users/'+u)),'permission-denied','This conversation is read-only.');
       need(await add(t,dateId,guestId,'completed_'+u,u,'completed_entry',{text:body,photoId:photoId??null},clock()),'already-exists','You already posted your one entry.');
       return {ok:true};
     });
   }
 };
}
module.exports={add,authorize,feature,messages};
