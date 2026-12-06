'use strict';
const {id,need}=require('../../../shared/errors');
const {inbox}=require('../infrastructure/notifications_repository');
async function emit(t,uid,key,type,dateId,at,extra={}){
 if(!uid)return;
 const p=inbox(uid)+'/'+id(key);
 if(!(await t.get(p)))t.set(p,{type,dateId,at,readAt:null,...extra});
}
function feature(store,clock){
 return {
   listMyNotifications:u=>store.list(inbox(u),{order:[['at','desc'],['__name__','desc']],limit:75}),
   countUnreadNotifications:async u=>({count:(await store.list(inbox(u),{where:[['readAt','==',null]],limit:101})).length}),
   markNotificationRead:(u,{notificationId})=>store.atomic(async t=>{
     const p=inbox(u)+'/'+id(notificationId),doc=await t.get(p);need(doc,'not-found','Notification not found.');
     if(doc.readAt===null)t.set(p,{...doc,readAt:clock()});return {ok:true};
   }),
   markAllNotificationsRead:async u=>{
     const cutoff=clock();let changed;
     do {
       changed=await store.atomic(async t=>{
         const rows=await t.list(inbox(u),{where:[['readAt','==',null],['at','<=',cutoff]],limit:200});
         for(const r of rows)t.set(inbox(u)+'/'+r.id,{...r.data,readAt:cutoff});
         return rows.length;
       });
     }while(changed===200);
     return {ok:true};
   }
 };
}
module.exports={emit,feature};
