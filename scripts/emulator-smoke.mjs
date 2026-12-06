import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const direct=process.argv.includes('--direct');
const localRequire=createRequire(new URL('../functions/index.js',import.meta.url));
let handlers,authAdmin;
if(direct){
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&process.env.FIREBASE_AUTH_EMULATOR_HOST&&process.env.FIREBASE_STORAGE_EMULATOR_HOST,'Start the local emulators first.');
  process.env.GCLOUD_PROJECT='demo-instadate2';
  process.env.FUNCTIONS_EMULATOR='true';
  process.env.FIREBASE_CONFIG=JSON.stringify({projectId:'demo-instadate2',storageBucket:'demo-instadate2.appspot.com'});
  handlers=localRequire('./index.js');
  authAdmin=localRequire('firebase-admin/auth').getAuth();
}
const base='http://127.0.0.1:5001/demo-instadate2/asia-southeast1/';
const auth='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key';
async function post(u,p,token){
 const response=await fetch(u,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(p),signal:AbortSignal.timeout(20000)});
 const result=await response.json();
 return {status:response.status,...result};
}
async function call(u,method,data={}){
 if(direct){
   const decoded=u?await authAdmin.verifyIdToken(u.idToken):null;
   return handlers[method].run({data,auth:decoded?{uid:decoded.uid,token:decoded}:null});
 }
 const r=await post(base+method,{data},u?.idToken);
 if(r.error)throw Object.assign(new Error(r.error.message),r.error);
 return r.result;
}
const px=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+fN1sAAAAASUVORK5CYII=','base64');
async function user(name,gender){
 const u=await post(auth,{email:name+'-'+crypto.randomUUID()+'@example.test',password:'Local-test-only-42',returnSecureToken:true});
 assert.ok(u.idToken,JSON.stringify(u));
 assert.equal((await call(u,'initializeAccount',{birthYear:1990})).eligible,true);
 const photos=[];
 for(let i=0;i<3;i++){
   const p=crypto.randomUUID(),path='uploads/'+u.localId+'/'+p;
   const r=await fetch('http://127.0.0.1:9199/v0/b/demo-instadate2.appspot.com/o?name='+encodeURIComponent(path),{method:'POST',
      headers:{authorization:'Firebase '+u.idToken,'content-type':'image/png','x-goog-upload-protocol':'raw'},body:px,signal:AbortSignal.timeout(15000)});
   assert.ok(r.ok,await r.text());photos.push(p);
 }
 await call(u,'saveProfileDraft',{profile:{displayName:name,fullName:name+' Private',gender,country:'MY',city:'Kuala Lumpur',photos}});
 assert.equal((await call(u,'completeProfile')).complete,true);
 assert.equal((await call(u,'seedMyTestTokens',{requestId:crypto.randomUUID()})).balance,20);
 return u;
}
if(direct)await assert.rejects(call(null,'getMyOnboarding'),{code:'unauthenticated'});
else {const result=await post(base+'getMyOnboarding',{data:{}});assert.equal(result.error.status,'UNAUTHENTICATED');}
const {host,guest}=await Promise.all([user('Host','Man'),user('Guest','Woman')]).then(([host,guest])=>({host,guest}));
const start=Math.floor((Date.now()+4*3600000)/60000)*60000;
const d=(await call(host,'createDate',{requestId:crypto.randomUUID(),date:{startsAt:start,localTime:new Date(start+8*3600000).toISOString().slice(0,16),timeZone:'Asia/Kuala_Lumpur',
 placeId:'demo-kuala-lumpur-cafe',country:'MY',city:'Kuala Lumpur',area:'City Centre',dateType:'Meal',whoPays:'Split',openTo:'Both',prestige:'$'}})).dateId;
const visible=(await call(guest,'listDiscoverableDates',{city:'Kuala Lumpur',country:'MY'})).dates.find(x=>x.dateId===d);
assert.ok(visible);assert.equal(visible.placeId,undefined);
const directListing=await call(guest,'getDiscoverableDate',{dateId:d});
assert.equal(directListing.placeId,undefined);assert.equal(directListing.profile.displayName,'Host');
await call(guest,'applyForDate',{dateId:d,requestId:crypto.randomUUID(),message:'Hello'});
const acceptance={dateId:d,guestId:guest.localId,requestId:crypto.randomUUID()};
await call(host,'acceptApplicant',acceptance);await call(host,'acceptApplicant',acceptance);
assert.ok((await call(guest,'getMyRelatedDate',{dateId:d})).venue);
await call(guest,'confirmDate',{dateId:d,requestId:crypto.randomUUID()});
assert.equal((await call(host,'getMyTokenWallet')).balance,19);
assert.equal((await call(guest,'getMyTokenWallet')).balance,19);
await call(guest,'cancelDate',{dateId:d,requestId:crypto.randomUUID()});
assert.equal((await call(host,'getMyTokenWallet')).balance,20);
assert.equal((await call(host,'getMyDate',{dateId:d})).state,'cancelled');
console.log('Emulator smoke: Auth, Storage, dates, hidden venue, tokens, cancellation passed.');
