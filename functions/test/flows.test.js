'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Accounts=require('../features/accounts/onboarding/onboarding_module'), Wallet=require('../features/payments/token_wallet/token_wallet_module'), Life=require('../features/dating/date_lifecycle/date_lifecycle_module'), Dates=require('../features/dating/date_objects/date_objects_module'), Safety=require('../features/safety/safety_module'), Chat=require('../features/chat/chat_module'), P=require('../features/dating/date_objects/date_objects_module');
function memory() {
 let records=new Map();
 const copy=v=>v==null?null:structuredClone(v);
 const read=(map,p)=>copy(map.get(p));
 const list=async(map,path,{where=[],order=[],after,limit}={})=>{
   const f=(x,k)=>k==='__name__'?x.id:x.data[k];
   const compare=(x,y)=>x===y?0:x<y?-1:1;
   const op=(x,o,v)=>o==='=='?x===v:o==='in'?v.includes(x):o==='>'?x>v:o==='>='?x>=v:o==='<'?x<v:x<=v;
   let rows=[...map].filter(([p])=>p.startsWith(path+'/')&&!p.slice(path.length+1).includes('/'))
    .map(([p,v])=>({id:p.slice(path.length+1),data:copy(v)})).filter(x=>where.every(([k,o,v])=>op(f(x,k),o,v)));
   if(order.length)rows.sort((a,b)=>order.reduce((n,[k,d])=>n||compare(f(a,k),f(b,k))*(d==='desc'?-1:1),0));
   if(after)rows=rows.filter(r=>order.reduce((n,[k,d],i)=>n||compare(f(r,k),after[i])*(d==='desc'?-1:1),0)>0);
   return limit?rows.slice(0,limit):rows;
 };
 let queue=Promise.resolve();
 return { get:async p=>read(records,p),list:(p,o)=>list(records,p,o),
  atomic(fn){const action=queue.then(async()=>{
   const snapshot=new Map(records);
   const v=await fn({get:async p=>read(snapshot,p),list:(p,o)=>list(snapshot,p,o),set:(p,v)=>snapshot.set(p,copy(v)),del:p=>snapshot.delete(p)});
   records=snapshot;return v;
  });queue=action.catch(()=>{});return action;}
 };
}
const T=Date.parse('2026-12-06T12:00:00Z'), H=3600000, PHOTOS=[1,2,3].map(n=>String(n).repeat(36));
async function setup({withoutTokens=[]}={}){
 const db=memory();let now=T,n=0;
 const clock=()=>now, media={check:async()=>true,read:async()=>({type:'image/jpeg',data:'fake'})},a=Accounts.feature(db,media,clock);
 const events=Life.feature(db,clock),dates=Dates.feature(db,{resolveVenueForDate:async(u,{placeId})=>({placeId,country:'MY',timeZone:'Asia/Kuala_Lumpur'}),
    venueForGuest:async()=>({venue:'Test (private)',address:'123 Venue St'})},media,events,clock);
 const discovery=require('../features/dating/date_discovery/date_discovery_module').feature(db,clock);
 const chat=Chat.feature(db,media,clock);
 const safety=Safety.feature(db,events,{delete:async()=>{}},clock);
 async function user(u,fields={},birthYear=1990,complete=true){
   await a.initializeAccount(u,{birthYear});
   if(!complete)return;
   await a.saveProfileDraft(u,{profile:{displayName:u,fullName:u+' Private',gender:u==='host'?'Man':'Woman',country:'MY',city:'KL',photos:PHOTOS,...fields}});
   assert.equal((await a.completeProfile(u)).complete,true);
   if(!withoutTokens.includes(u))await db.atomic(t=>Wallet.move(t,u,'seed',3,'test',null,clock()));
 }
 for(const u of ['host','guest','guest2','host2'])await user(u);
 async function create(u='host',hours=4,extra={}){
   const startsAt=T+hours*H,localTime=new Date(startsAt+8*H).toISOString().slice(0,16);
   return (await dates.createDate(u,{requestId:'create'+(++n),date:{startsAt,localTime,timeZone:'Asia/Kuala_Lumpur',city:'KL',country:'MY',area:'Centre',placeId:'test',dateType:'Meal',whoPays:'Split',openTo:'Both',prestige:'$',...extra}})).dateId;
 }
 const run=(f,u,d,extra={})=>events[f](u,{dateId:d,requestId:'action'+(++n),...extra});
 const bal=async u=>(await db.get(Wallet.wallet(u)))?.balance??0;
 const browse=(u='guest',x={})=>discovery.listDiscoverableDates(u,{country:'MY',city:'KL',...x});
 return {db,a,events,dates,discovery,chat,safety,clock,at:x=>now=x,user,create,run,bal,browse};
}
test('calendar-year eligibility updates quickly and required fields and photos enforced',async()=>{
 const h=await setup();
 await h.user('young',{},2008,false);
 assert.equal((await h.a.getMyOnboarding('young')).eligible,false);
 await assert.rejects(h.browse('young'),{code:'permission-denied'});
 await h.a.updateBirthYear('young',{birthYear:2007});
 assert.equal((await h.a.getMyOnboarding('young')).eligible,true);
 assert.equal((await h.a.completeProfile('young')).complete,false);
 const d=await h.create();
 assert.equal((await h.browse('young')).dates.length,1);
 await assert.rejects(h.run('applyForDate','young',d),{code:'failed-precondition'});
});
test('discovery redacts venue and private profile fields, keeps own applied badge',async()=>{
 const h=await setup(),d=await h.create();
 assert.deepEqual((await h.browse('host')).dates,[]);
 assert.deepEqual((await h.browse('guest',{whoPays:'Guest pays'})).dates,[]);
 const [v]=(await h.browse()).dates;
 assert.equal(v.dateId,d);assert.equal(v.placeId,undefined);assert.equal(v.host.displayName,'host');
 const p=await h.discovery.getDiscoveryHostProfile('guest',{dateId:d});
 assert.equal(p.fullName,undefined);assert.equal(p.birthYear,undefined);
 await h.run('applyForDate','guest',d);
 assert.equal((await h.browse()).dates[0].status,'applied');
 await h.run('acceptApplicant','host',d,{guestId:'guest'});
 assert.deepEqual((await h.browse('guest2')).dates,[]);
 await assert.rejects(h.dates.getMyRelatedDate('guest2',{dateId:d}),{code:'not-found'});
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).venue.address,'123 Venue St');
});
test('accept and confirm charge once and cancellation credits only counterparty',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d,{message:'Hello'});
 const accept={dateId:d,guestId:'guest',requestId:'same1'};
 await Promise.all([h.events.acceptApplicant('host',accept),h.events.acceptApplicant('host',accept)]);
 assert.equal(await h.bal('host'),2);
 const confirm={dateId:d,requestId:'same2'};
 await Promise.all([h.events.confirmDate('guest',confirm),h.events.confirmDate('guest',confirm)]);
 assert.equal(await h.bal('guest'),2);
 const c={dateId:d,requestId:'same3'};
 await Promise.all([h.events.cancelDate('guest',c),h.events.cancelDate('guest',c)]);
 assert.equal(await h.bal('guest'),2);assert.equal(await h.bal('host'),3);
 assert.equal((await h.db.get(P.datePath(d))).state,'cancelled');
});
test('selected guest decline reopens once and leaves the other applicant valid',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('applyForDate','guest2',d);
 await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('declineAcceptance','guest',d);
 assert.equal(await h.bal('host'),3);
 const r=await h.db.get(P.datePath(d));assert.equal(r.state,'applied');assert.equal(r.locked,true);
 await h.run('acceptApplicant','host',d,{guestId:'guest2'});
 assert.equal((await h.db.get(P.datePath(d))).selectedGuest,'guest2');assert.equal(await h.bal('host'),2);
});
test('conflicting dates block before debit, exactly two hours is allowed',async()=>{
 const h=await setup(),d=await h.create(),near=await h.create('host2',5.5),edge=await h.create('host2',6);
 for(const x of [d,near,edge])await h.run('applyForDate','guest',x);
 await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 await assert.rejects(h.run('acceptApplicant','host2',near,{guestId:'guest'}),{code:'failed-precondition'});
 assert.equal(await h.bal('host2'),3);
 await h.run('acceptApplicant','host2',edge,{guestId:'guest'});assert.equal(await h.bal('host2'),2);
 assert.equal(P.slotConflict(0,2*H),false);
});
test('reminder is sent once, late confirm is rejected, expiry returns host token once',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});
 h.at(T+2.5*H);await h.events.advanceDueDate(d);await h.events.advanceDueDate(d);
 let items=await h.db.list('inboxes/guest/items');
 assert.equal(items.filter(r=>r.data.type==='confirmation_reminder').length,1);
 h.at(T+3*H);await assert.rejects(h.run('confirmDate','guest',d),{code:'failed-precondition'});
 await h.events.advanceDueDate(d);await h.events.advanceDueDate(d);
 assert.equal((await h.db.get(P.datePath(d))).state,'expired');assert.equal(await h.bal('host'),3);
});
test('insufficient balance leaves acceptance untouched',async()=>{
 const h=await setup({withoutTokens:['host']}),d=await h.create();
 await h.run('applyForDate','guest',d);
 await assert.rejects(h.run('acceptApplicant','host',d,{guestId:'guest'}),{code:'failed-precondition'});
 assert.equal((await h.db.get(P.datePath(d))).state,'applied');assert.equal(await h.bal('host'),0);
});
test('block cancels upcoming confirmed date, credits counterpart, preserves private thread',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d,{message:'Allowed action note'});
 await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 await h.safety.blockUser('guest',{targetUid:'host',confirmed:true});
 assert.equal((await h.db.get(P.datePath(d))).state,'cancelled');assert.equal(await h.bal('host'),3);
 assert.equal((await h.chat.listDateMessages('guest',{dateId:d,guestId:'guest'})).messages.length,1);
 await assert.rejects(h.chat.listDateMessages('guest2',{dateId:d,guestId:'guest'}),{code:'not-found'});
});
test('account deletion credits counterpart, closes wallet and strips dating profile',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 await h.safety.deleteMyAccount('host',{confirmed:true},{authAt:T});
 assert.equal(await h.db.get('profiles/host'),null);assert.equal((await h.a.getMyOnboarding('host')).status,'deleted');
 assert.equal(await h.bal('host'),0);assert.equal(await h.bal('guest'),3);
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).host.displayName,'Deleted account');
});
test('only one completed entry per participant, never before start',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 const data={dateId:d,guestId:'guest',text:'A post-date note',photoId:PHOTOS[0]};
 await assert.rejects(h.chat.postCompletedDateEntry('guest',data),{code:'failed-precondition'});
 h.at(T+4*H);await h.events.advanceDueDate(d);
 await h.chat.postCompletedDateEntry('guest',data);
 await assert.rejects(h.chat.postCompletedDateEntry('guest',data),{code:'already-exists'});
});
test('checkout stays disabled',async()=>{
 const h=await setup(),w=Wallet.feature(h.db,h.clock);
 await assert.rejects(w.startTokenPurchase(),{code:'failed-precondition'});
 assert.equal((await w.listTokenPacks('guest'))[3].amountMinor,1500);
});

test('direct Discovery detail obeys the same privacy and visibility rules',async()=>{
 const h=await setup(),d=await h.create();
 assert.equal((await h.discovery.getDiscoverableDate('guest',{dateId:d})).placeId,undefined);
 await assert.rejects(h.discovery.getDiscoverableDate('host',{dateId:d}),{code:'not-found'});
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});
 await assert.rejects(h.discovery.getDiscoverableDate('guest2',{dateId:d}),{code:'not-found'});
});
