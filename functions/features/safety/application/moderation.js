'use strict';
const {id,str,optional,need}=require('../../../shared/errors');
const A=require('../../accounts/onboarding/onboarding_module');
const P=require('../../dating/date_objects/date_objects_module');
const {block}=require('../infrastructure/block_repository');
const {messages,authorize}=require('../../chat/chat_module');
const {wallet}=require('../../payments/token_wallet/token_wallet_module');
function feature(store,life,authService,clock) {
 async function* paginate(path){
    let cursor=null;
    do{
      const rows=await store.list(path,{order:[['__name__','asc']],limit:50,...(cursor?{after:[cursor]}:{})});
      for(const row of rows)yield row;
      cursor=rows.length===50?rows.at(-1).id:null;
    }while(cursor);
 }
 async function invalidate(u,reason){
  for(const path of [P.hostDates(u),P.related(u)])for await(const d of paginate(path)){
    await life.systemCancel(d.id,u,reason);
  }
 }
 async function impact(u,other=null){
   const hits=[];
   for(const path of [P.hostDates(u),P.related(u)])for await(const row of paginate(path)){
     const d=await store.get(P.datePath(row.id));
     if(d&&d.state==='confirmed'&&d.startsAt>clock()&&[d.hostUid,d.selectedGuest].includes(u)&&
          (!other||[d.hostUid,d.selectedGuest].includes(other)))hits.push({dateId:row.id,startsAt:d.startsAt});
   }
   return hits;
 }
 const admin=a=>need(a.admin,'permission-denied','Admins only.');
 return {
   async previewBlock(u,{targetUid}){
     const v=id(targetUid);need(u!==v,'invalid-argument','Cannot block yourself.');
     return {dates:await impact(u,v)};
   },
   async blockUser(u,{targetUid,confirmed}){
     const v=id(targetUid);need(u!==v&&confirmed===true,'invalid-argument','Confirm the block first.');
     await store.atomic(async t=>{
       need(await t.get(A.accounts(v)),'not-found','User unavailable.');
       if(!await t.get(block(u,v)))t.set(block(u,v),{at:clock(),cleanupPending:true});
     });
     // Filter every candidate inside the transactional lifecycle operation as well.
     for await(const row of paginate(P.hostDates(u)))await life.blockDate(row.id,u,v);
     for await(const row of paginate(P.related(u)))await life.blockDate(row.id,u,v);
     await store.atomic(t=>t.set(block(u,v),{at:clock(),cleanupPending:false}));
     return {ok:true};
   },
   async unblockUser(u,{targetUid}){
     const p=block(u,id(targetUid));
     return store.atomic(async t=>{need(!(await t.get(p))?.cleanupPending,'failed-precondition','Retry the block while its cleanup is pending.');t.del(p);return {ok:true};});
   },
   listMyBlocks:u=>store.list('blocks/'+u+'/users',{limit:200}),
   async reportAbuse(u,{kind,dateId,guestId,messageId,reason,description,requestId}){
     need(['profile','date','message'].includes(kind),'invalid-argument','Invalid report type.');
     const d=id(dateId),date=await store.get(P.datePath(d));
     need(date,'not-found','Report target unavailable.');
     const other=guestId?id(guestId):u;
     if(date.hostUid===u&&kind==='profile')need(other!==u&&await store.get(P.pair(d,other)),'not-found','Profile unavailable.');
     if(date.hostUid!==u&&!await store.get(P.pair(d,u))){
       const a=await store.get(A.accounts(u));need(A.eligible(a,clock())&&P.isOpen(date)&&!date.hidden&&clock()<P.cutoff(date),'not-found','Report target unavailable.');
     }
     const subject=kind==='profile'&&u===date.hostUid?other:date.hostUid;
     let source=null;
     if(kind==='message'){
       await authorize(store,u,d,other);
       const m=id(messageId),entry=await store.get(messages(d,other)+'/'+m);
       need(entry&&entry.actor!==u,'not-found','Message unavailable.');
       source={id:m,actor:entry.actor,type:entry.type,text:entry.text,photoId:entry.photoId??null,at:entry.at};
     }
     return store.atomic(async t=>{
       const p='reports/'+u+'_'+id(requestId);
       if(!await t.get(p))t.set(p,{reporter:u,subject:source?.actor??subject,kind,dateId:d,guestId:other,
         reason:str(reason,80),description:optional(description,1000),source,status:'open',createdAt:clock()});
       return {ok:true};
     });
   },
   listReports:(_u,_x,a)=>{admin(a);return store.list('reports',{order:[['createdAt','desc']],limit:100});},
   async moderateReport(u,{reportId,action},a){
     admin(a);need(['dismiss','hide','suspend'].includes(action),'invalid-argument','Unknown moderation action.');
     const p='reports/'+id(reportId);
     const result=await store.atomic(async t=>{
       const r=await t.get(p);need(r,'not-found','Report not found.');
       if(r.status!=='open'){
         need(r.status===action,'failed-precondition','This report already has a different resolution.');return r;
       }
       if(action==='hide'){
         if(r.kind==='message'){
           const ref=messages(r.dateId,r.guestId)+'/'+r.source.id,doc=await t.get(ref);
           if(doc)t.set(ref,{...doc,hidden:true});
         }else if(r.kind==='date'){
           const ref=P.datePath(r.dateId),doc=await t.get(ref);if(doc)t.set(ref,{...doc,hidden:true});
         }else{
           const ref=A.profiles(r.subject),doc=await t.get(ref);if(doc)t.set(ref,{...doc,hidden:true});
         }
       }
       if(action==='suspend'){
         const ref=A.accounts(r.subject),doc=await t.get(ref);
         if(doc?.status==='active')t.set(ref,{...doc,status:'suspended',updatedAt:clock()});
       }
       t.set(p,{...r,status:action,reviewer:u,resolvedAt:clock()});return r;
     });
     if(action==='suspend')await invalidate(result.subject,'suspension');
     return {ok:true};
   },
   async previewDeleteAccount(u){return {dates:await impact(u),tokenBalance:(await store.get(wallet(u)))?.balance??0};},
   async deleteMyAccount(u,{confirmed},actor){
     need(confirmed===true&&Number.isFinite(actor.authAt)&&Math.abs(clock()-actor.authAt)<5*60000,'failed-precondition','Sign in again before deleting your account.');
     await store.atomic(async t=>{
       const a=await t.get(A.accounts(u));need(a,'not-found','Account not found.');
       if(a.status!=='deleted')t.set(A.accounts(u),{...a,status:'deleting',updatedAt:clock()});
       t.del(A.profiles(u));t.del(A.drafts(u));
     });
     await invalidate(u,'account_deletion');
     await store.atomic(async t=>{
       const w=await t.get(wallet(u));
       if(w?.balance>0)t.set(wallet(u),{balance:0,closed:true,updatedAt:clock()});
       t.set(A.accounts(u),{status:'deleted',complete:false,deletedAt:clock()});
     });
     // Auth deletion is last. A retry is safe if cleanup or Auth deletion failed.
     await authService.delete(u);
     return {ok:true};
   }
 };
}
module.exports={feature};
