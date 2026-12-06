'use strict';
const {need,id}=require('../../../../shared/errors');
const {accounts,requireEligible}=require('../../../accounts/onboarding/onboarding_module');
const packs=[{id:'one',tokens:1,currency:'USD',amountMinor:150},{id:'five',tokens:5,currency:'USD',amountMinor:500},
{id:'twelve',tokens:12,currency:'USD',amountMinor:1000},{id:'nineteen',tokens:19,currency:'USD',amountMinor:1500}].map(x=>({...x,active:true}));
const {wallet,entries,packDoc}=require('../infrastructure/token_wallet_repository');
async function move(t,u,key,amount,reason,dateId,now){
 const p=entries(u)+'/'+id(key);
 if(await t.get(p))return false;
 const w=await t.get(wallet(u)),balance=(w?.balance??0)+amount;
 need(balance>=0,'failed-precondition','Not enough tokens.');
 t.set(wallet(u),{balance,updatedAt:now});t.set(p,{amount,reason,dateId:dateId??null,at:now});return true;
}
function feature(store,clock){
 return {
   listTokenPacks:async u=>{requireEligible(await store.get(accounts(u)),clock());return (await store.get(packDoc))?.packs.filter(p=>p.active)??packs;},
   getMyTokenWallet:async u=>({balance:(await store.get(wallet(u)))?.balance??0,liveCheckout:false}),
   listMyTokenTransactions:async u=>store.list(entries(u),{order:[['at','desc']],limit:50}),
   startTokenPurchase:async()=>need(false,'failed-precondition','Live checkout is disabled pending provider approval.'),
   getMyPaymentStatus:async()=>({liveCheckout:false}),
   setTokenPacks:async (_u,{packs:input},actor)=>{
     need(actor.admin,'permission-denied','Admins only.');
     need(Array.isArray(input)&&input.length>=1&&input.length<=20,'invalid-argument','Provide one to twenty packs.');
     const next=input.map(p=>{
       need(p.currency==='USD'&&Number.isInteger(p.amountMinor)&&p.amountMinor>0&&p.amountMinor<=100000&&Number.isInteger(p.tokens)&&p.tokens>0&&p.tokens<=10000,'invalid-argument','Invalid USD token pack.');
       return {id:id(p.id),currency:'USD',amountMinor:p.amountMinor,tokens:p.tokens,active:p.active===true};
     });
     need(new Set(next.map(p=>p.id)).size===next.length,'invalid-argument','Duplicate pack ID.');
     return store.atomic(t=>{t.set(packDoc,{packs:next,updatedAt:clock()});return {packs:next};});
   },
   seedMyTestTokens:async(u,{requestId})=>{
     need(process.env.FUNCTIONS_EMULATOR==='true'&&/^demo-/.test(process.env.GCLOUD_PROJECT??''),'permission-denied','Token seeding is emulator-only.');
     return store.atomic(async t=>{requireEligible(await t.get(accounts(u)),clock());await move(t,u,'test_'+id(requestId),20,'test_credit',null,clock());return {balance:(await t.get(wallet(u)))?.balance};});
   }
 };
}
module.exports={move,feature,wallet};
