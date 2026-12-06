'use strict';
const {id,need,optional}=require('../../../../shared/errors');
const {accounts,profiles,requireComplete,eligible}=require('../../../accounts/onboarding/onboarding_module');
const {move}=require('../../../payments/token_wallet/token_wallet_module');
const {emit}=require('../../../notifications/notifications_module');
const {add}=require('../../../chat/chat_module');
const P=require('../../date_objects/date_objects_module');
const {block,blocked}=require('../../../safety/safety_module');
async function accountPair(t,u,v,now){
 const [a,b]=await Promise.all([t.get(accounts(u)),t.get(accounts(v))]);
 requireComplete(a,now);requireComplete(b,now);need(!await blocked(t,u,v),'permission-denied','This interaction is unavailable.');
}
async function conflict(t,u,v,d,startsAt){
 // The participant schedule lock is written by both confirmation and cancellation.
 // Reading it serializes conflicting commitments even when the range was empty.
 for(const uid of [u,v].sort()) {
   await t.get('scheduleLocks/'+uid);
   const found=await t.list('schedules/'+uid+'/confirmed',{where:[['startsAt','>',startsAt-7200000],['startsAt','<',startsAt+7200000]],limit:4});
   need(found.every(row=>row.id===d),'failed-precondition','One participant has a conflicting date.');
 }
}
const relation=(t,u,d,other,role,status,now)=>t.set(P.related(u)+'/'+id(d),{other,role,status,updatedAt:now});
const dated=(t,d,data)=>t.set(P.datePath(d),data);
const notice=(t,u,key,type,d,at,extra)=>emit(t,u,key,type,d,at,extra);
const participant=(t,d,u,old,status,now)=>t.set(P.pair(d,u),{...old,status,updatedAt:now});
const summary=(d)=>({state:d.state,selectedGuest:d.selectedGuest??null,cutoff:P.cutoff(d)});
function feature(store,clock) {
 async function transition(u,input,kind) {
   const d=id(input.dateId),request=id(input.requestId),text=optional(input.message,600);
   const key='action_'+request;
   return store.atomic(async t=>{
     const now=clock(),p=P.datePath(d),current=await t.get(p);
     need(current&&!current.hidden,'not-found','Date unavailable.');
     const host=current.hostUid,guest=['invite','accept'].includes(kind)?id(input.guestId):u;
     const ref='commands/'+u+'/items/'+request;
     const prior=await t.get(ref);
     if(prior){need(prior.d===d&&prior.kind===kind&&prior.guest===guest,'already-exists','Request ID already used.');return prior.result;}
     need(guest!==host||kind==='cancel','permission-denied','Use the host action for this date.');
     need(!P.terminal(current.state),'failed-precondition','This date is closed.');
     if(kind!=='cancel')need(now<P.cutoff(current),'failed-precondition','The confirmation cutoff has passed.');
     let next={...current,updatedAt:now};
     if(kind==='cancel') {
       need((u===host||u===current.selectedGuest&&current.state==='confirmed')&&(current.state==='confirmed'?now<current.startsAt:now<P.cutoff(current)),'permission-denied','This date cannot be cancelled.');
       next=await cancelInTransaction(t,d,current,u,now,key,text);
     }else{
       const g=id(guest),q=P.pair(d,g),old=await t.get(q);
       await accountPair(t,host,g,now);
       if(['apply','invite','declineInvite','accept'].includes(kind))need(P.isOpen(current),'failed-precondition','This date is not open.');
       if(['apply','invite'].includes(kind)&&!old){
         const existing=await t.list(P.pairs(d),{limit:40});
         need(existing.length<40,'resource-exhausted','This date has reached its participation limit.');
       }
       if(kind==='apply'){
         const profile=await t.get(profiles(g));
         need(P.canJoin(profile?.gender,current.openTo),'permission-denied','This date is not open to this profile.');
         need(!old||['invited','invite_declined'].includes(old.status),'already-exists','You have already applied.');
         participant(t,d,g,old,'applied',now);relation(t,g,d,host,'guest','applied',now);
         next={...next,state:'applied',locked:true,applicationCount:(next.applicationCount??0)+1};
         await notice(t,host,key,'application',d,now,{guestId:g});
       }else if(kind==='invite'){
         need(u===host&&!old,'failed-precondition','This person cannot be invited again.');
         const profile=await t.get(profiles(g));need(P.canJoin(profile?.gender,current.openTo),'permission-denied','This date is not open to this profile.');
         participant(t,d,g,old,'invited',now);relation(t,g,d,host,'guest','invited',now);next.locked=true;
         await notice(t,g,key,'invitation',d,now);
       }else if(kind==='declineInvite'){
         need(old?.status==='invited','failed-precondition','No pending invitation.');
         participant(t,d,g,old,'invite_declined',now);relation(t,g,d,host,'guest','invite_declined',now);
         await notice(t,host,key,'invite_declined',d,now,{guestId:g});
       }else if(kind==='accept'){
         need(u===host&&old?.status==='applied','failed-precondition','Choose a pending applicant.');
         await conflict(t,host,g,d,current.startsAt);
         const sequence=(current.sequence??0)+1;
         await move(t,host,d+'_accept_'+sequence,-1,'date_accept',d,now);
         participant(t,d,g,old,'accepted',now);relation(t,g,d,host,'guest','accepted',now);
         const remind=P.cutoff(current)-1800000;
         next={...next,state:'accepted',selectedGuest:g,sequence,locked:true,dueAt:now<remind?remind:P.cutoff(current),reminderSent:now>=remind};
         await notice(t,g,key,'accepted',d,now,{deadline:P.cutoff(current)});
       }else if(kind==='decline'){
         need(current.state==='accepted'&&current.selectedGuest===u,'permission-denied','Only the accepted guest may decline.');
         await move(t,host,d+'_return_'+current.sequence,1,'guest_declined',d,now);
         participant(t,d,g,old,'declined',now);relation(t,g,d,host,'guest','declined',now);
         const count=Math.max(0,(current.applicationCount??1)-1);
         next={...next,state:count?'applied':'active',applicationCount:count,selectedGuest:null,dueAt:P.cutoff(current),reminderSent:false};
         await notice(t,host,key,'declined',d,now,{guestId:g});
       }else if(kind==='confirm'){
         need(current.state==='accepted'&&current.selectedGuest===u,'permission-denied','Only the accepted guest may confirm.');
         await conflict(t,host,g,d,current.startsAt);
         await move(t,g,d+'_confirm_'+current.sequence,-1,'date_confirm',d,now);
         for(const uid of [host,g]){
           t.set(P.slot(uid,d),{startsAt:current.startsAt});
           t.set('scheduleLocks/'+uid,{lastChange:now});
         }
         participant(t,d,g,old,'confirmed',now);relation(t,g,d,host,'guest','confirmed',now);
         next={...next,state:'confirmed',dueAt:current.startsAt};
         for(const row of await t.list(P.pairs(d),{limit:40})){
           if(row.id!==g&&['applied','invited'].includes(row.data.status)){
             participant(t,d,row.id,row.data,'closed',now);
             relation(t,row.id,d,host,'guest','closed',now);
           }
         }
         await notice(t,host,key,'confirmed',d,now,{guestId:g});
       }else need(false,'invalid-argument','Unknown date action.');
       if(text)await add(t,d,g,key,u,kind,{text},now);
     }
     dated(t,d,next);
     const result=summary(next);t.set(ref,{d,kind,guest,result,at:now});return result;
   });
 }
 async function cancelInTransaction(t,d,current,actor,now,key,text='',reason='participant',protectedUid=null) {
   const g=current.selectedGuest;
   if(current.state==='confirmed'&&g) {
     const other=protectedUid??(actor===current.hostUid?g:current.hostUid);
     await move(t,other,d+'_cancel_credit_'+current.sequence,1,'date_cancelled_by_other',d,now);
     for(const uid of [current.hostUid,g]){
       t.del(P.slot(uid,d));t.set('scheduleLocks/'+uid,{lastChange:now});
     }
     if(other!==actor)await notice(t,other,key,'cancelled',d,now);
   }else{
     for(const row of await t.list(P.pairs(d),{limit:40})){
       if(['applied','invited','accepted'].includes(row.data.status)){
         participant(t,d,row.id,row.data,'cancelled',now);
         relation(t,row.id,d,current.hostUid,'guest','cancelled',now);
         if(row.id!==actor)await notice(t,row.id,key,'cancelled',d,now);
       }
     }
   }
   if(g&&text)await add(t,d,g,key,actor,'cancel',{text},now);
   if(g)relation(t,g,d,current.hostUid,'guest','cancelled',now);
   return {...current,state:'cancelled',dueAt:null,cancelledAt:now,cancelledBy:actor,cancelReason:reason,updatedAt:now};
 }
 async function blockDate(d,actor,other){
   return store.atomic(async t=>{
     const curr=await t.get(P.datePath(d)),now=clock();
     if(!curr||P.terminal(curr.state)||curr.startsAt<=now)return false;
     if(curr.state==='confirmed'&&[curr.hostUid,curr.selectedGuest].includes(actor)&&[curr.hostUid,curr.selectedGuest].includes(other)){
       dated(t,d,await cancelInTransaction(t,d,curr,actor,now,'block_'+d,'','participant'));return true;
     }
     const g=curr.hostUid===actor?other:curr.hostUid===other?actor:null;
     if(!g)return false;
     const old=await t.get(P.pair(d,g));
     if(!old||!['accepted','applied','invited'].includes(old.status))return false;
     const selected=curr.state==='accepted'&&curr.selectedGuest===g;
     if(selected&&actor===curr.hostUid){
       dated(t,d,await cancelInTransaction(t,d,curr,actor,now,'block_'+d,'','participant'));return true;
     }
     if(selected)await move(t,curr.hostUid,d+'_return_'+curr.sequence,1,'guest_unavailable',d,now);
     participant(t,d,g,old,'withdrawn',now);relation(t,g,d,curr.hostUid,'guest','withdrawn',now);
     if(old.status!=='invited'){
       const n=Math.max(0,(curr.applicationCount??0)-1);
       if(selected||P.isOpen(curr)){
         const expired=now>=P.cutoff(curr);
         dated(t,d,{...curr,applicationCount:n,selectedGuest:null,state:expired?'expired':n?'applied':'active',dueAt:expired?null:P.cutoff(curr)});
       }else dated(t,d,{...curr,applicationCount:n});
     }
     return true;
   });
 }
 async function systemCancel(d,affected,reason){
   return store.atomic(async t=>{
     const curr=await t.get(P.datePath(d)),now=clock();
     if(!curr||P.terminal(curr.state)||curr.startsAt<=now)return false;
     if(curr.hostUid===affected){
       dated(t,d,await cancelInTransaction(t,d,curr,affected,now,'system_'+d,'',reason));return true;
     }
     if(curr.selectedGuest===affected){
       if(curr.state==='confirmed'){
         dated(t,d,await cancelInTransaction(t,d,curr,affected,now,'system_'+d,'',reason));return true;
       }
       if(curr.state==='accepted') {
         await move(t,curr.hostUid,d+'_return_'+curr.sequence,1,'guest_unavailable',d,now);
         const old=await t.get(P.pair(d,affected));participant(t,d,affected,old,'declined',now);
         relation(t,affected,d,curr.hostUid,'guest','declined',now);
         await notice(t,curr.hostUid,'system_'+d,'declined',d,now,{guestId:affected});
         const count=Math.max(0,(curr.applicationCount??1)-1);
         dated(t,d,{...curr,state:now>=P.cutoff(curr)?'expired':count?'applied':'active',
           selectedGuest:null,applicationCount:count,dueAt:now>=P.cutoff(curr)?null:P.cutoff(curr)});return true;
       }
     }
     const old=await t.get(P.pair(d,affected));
     if(old&&['applied','invited'].includes(old.status)){
       participant(t,d,affected,old,'withdrawn',now);relation(t,affected,d,curr.hostUid,'guest','withdrawn',now);
       if(old.status==='applied'&&P.isOpen(curr)){
         const n=Math.max(0,(curr.applicationCount??1)-1);
         dated(t,d,{...curr,applicationCount:n,state:n?'applied':'active'});
       }
       return true;
     }
     return false;
   });
 }
 async function advanceDueDate(d){
   return store.atomic(async t=>{
     const curr=await t.get(P.datePath(d)),now=clock();
     if(!curr||curr.dueAt===null||curr.dueAt>now)return false;
     if(P.isOpen(curr)||curr.state==='accepted'){
       if(now>=P.cutoff(curr)){
         if(curr.state==='accepted'){
           await move(t,curr.hostUid,d+'_return_'+curr.sequence,1,'confirmation_expired',d,now);
           await notice(t,curr.hostUid,'expire_'+d,'expired',d,now);
           await notice(t,curr.selectedGuest,'expire_'+d,'expired',d,now);
           relation(t,curr.selectedGuest,d,curr.hostUid,'guest','expired',now);
         }
         dated(t,d,{...curr,state:'expired',dueAt:null,expiredAt:now});return true;
       }
       if(curr.state==='accepted'&&!curr.reminderSent){
         await notice(t,curr.selectedGuest,'reminder_'+d+'_'+curr.sequence,'confirmation_reminder',d,now,{deadline:P.cutoff(curr)});
         dated(t,d,{...curr,dueAt:P.cutoff(curr),reminderSent:true});return true;
       }
     }else if(curr.state==='confirmed'&&now>=curr.startsAt){
       dated(t,d,{...curr,state:'completed',dueAt:null,completedAt:now});return true;
     }
     return false;
   });
 }
 return {
   applyForDate:(u,v)=>transition(u,v,'apply'),inviteToDate:(u,v)=>transition(u,v,'invite'),
   declineInvitation:(u,v)=>transition(u,v,'declineInvite'),acceptApplicant:(u,v)=>transition(u,v,'accept'),
   declineAcceptance:(u,v)=>transition(u,v,'decline'),confirmDate:(u,v)=>transition(u,v,'confirm'),
   cancelDate:(u,v)=>transition(u,v,'cancel'),systemCancel,blockDate,advanceDueDate,
   async advanceDue(){
     const rows=await store.list('dates',{where:[['dueAt','>',0],['dueAt','<=',clock()]],order:[['dueAt','asc']],limit:100});
     let updated=0;
     for(const row of rows)if(await advanceDueDate(row.id))updated++;
     return {updated};
   }
 };
}
module.exports={feature};
