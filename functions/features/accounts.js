'use strict';
const {need,id,str,optional}=require('../shared/errors');
const form=['fullName','displayName','gender','country','city'];
const opts=['education','occupation','religion','datingPreference','aboutMe'];
const accounts=u=>'accounts/'+id(u), drafts=u=>'profileDrafts/'+id(u), profiles=u=>'profiles/'+id(u);
const isoCountry=v=>/^[A-Z]{2}$/.test(v);
function year(now){return Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Kuala_Lumpur',year:'numeric'}).format(now));}
function validYear(v,now){need(Number.isInteger(v)&&v>=1900&&v<=year(now),'invalid-argument','Enter a valid birth year.');return v;}
function eligible(a,now){return !!a&&a.status==='active'&&Number.isInteger(a.birthYear)&&year(now)-a.birthYear>=19;}
function requireEligible(a,now){need(eligible(a,now),'permission-denied','An age-eligible account is required.');return a;}
function requireComplete(a,now){requireEligible(a,now);need(a.complete===true,'failed-precondition','Complete your profile first.');return a;}
function normalize(x={}) {
  need(x&&typeof x==='object'&&!Array.isArray(x),'invalid-argument','Expected profile fields.');
  const y={};
  for(const key of [...form,...opts])y[key]=optional(x[key],key==='aboutMe'?1500:120);
  y.country=y.country.toUpperCase();
  if(y.country)need(isoCountry(y.country),'invalid-argument','Use a two-letter country code.');
  if(y.gender)need(['Man','Woman','Other'].includes(y.gender),'invalid-argument','Invalid gender.');
  y.height=x.height==null||x.height===''?null:Number(x.height);
  need(y.height===null||Number.isFinite(y.height)&&y.height>0&&y.height<=300,'invalid-argument','Invalid height.');
  y.photos=x.photos??[];
  need(Array.isArray(y.photos)&&y.photos.length<=3&&y.photos.every(v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v))&&new Set(y.photos).size===y.photos.length,'invalid-argument','Choose three distinct photos.');
  return y;
}
const publicFields=({fullName,...p})=>p;
const missing=x=>[...form.filter(k=>!x[k]),...(x.photos.length===3?[]:['threePhotos'])];
function feature(store,media,clock) {
 const view=(a,d)=>({registered:!!a,birthYear:a?.birthYear??null,eligible:eligible(a,clock()),complete:!!a?.complete,status:a?.status??null,draft:d??{}});
 const verifyPhotos=async(u,f)=>{
   const checked=await Promise.all(f.photos.map(p=>media.check(u,p)));
   need(checked.every(Boolean),'failed-precondition','One or more photos could not be verified.');
 };
 return {
   initializeAccount:(u,{birthYear})=>store.atomic(async t=>{
     const a=await t.get(accounts(u)),d=await t.get(drafts(u));
     if(a)return view(a,d);
     const v={birthYear:validYear(birthYear,clock()),status:'active',complete:false,createdAt:clock()};
     t.set(accounts(u),v);return view(v,null);
   }),
   getMyOnboarding:async u=>view(await store.get(accounts(u)),await store.get(drafts(u))),
   updateBirthYear:(u,{birthYear})=>store.atomic(async t=>{
     const a=await t.get(accounts(u));need(a?.status==='active','permission-denied','Account unavailable.');
     const v={...a,birthYear:validYear(birthYear,clock()),updatedAt:clock()};t.set(accounts(u),v);
     return view(v,await t.get(drafts(u)));
   }),
   saveProfileDraft:(u,{profile})=>store.atomic(async t=>{
     const a=requireEligible(await t.get(accounts(u)),clock());
     need(!a.complete,'failed-precondition','Use profile editing instead.');
     const f=normalize(profile);t.set(drafts(u),f);return view(a,f);
   }),
   completeProfile:async (u)=>{
     const first=normalize(await store.get(drafts(u))??{});
     const absent=missing(first);if(absent.length)return {complete:false,missing:absent};
     await verifyPhotos(u,first);
     return store.atomic(async t=>{
       const a=requireEligible(await t.get(accounts(u)),clock());
       if(a.complete)return {complete:true,missing:[]};
       const current=normalize(await t.get(drafts(u))??{});
       need(JSON.stringify(current)===JSON.stringify(first),'aborted','Reload the changed profile before completing.');
       t.set(profiles(u),publicFields(first));t.set(accounts(u),{...a,complete:true});return {complete:true,missing:[]};
     });
   },
   updateMyProfile:async(u,{profile})=>{
     const f=normalize(profile);need(!missing(f).length,'invalid-argument','Required fields and three photos must be kept.');
     await verifyPhotos(u,f);
     return store.atomic(async t=>{
       requireComplete(await t.get(accounts(u)),clock());t.set(drafts(u),f);t.set(profiles(u),{...publicFields(f),...((await t.get(profiles(u)))?.hidden?{hidden:true}:{})});return view(await t.get(accounts(u)),f);
     });
   }
 };
}
module.exports={accounts,drafts,profiles,eligible,requireEligible,requireComplete,feature,normalize,missing};
