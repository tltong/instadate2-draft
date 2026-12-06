'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const {getStorage}=require('firebase-admin/storage');
const {getAuth}=require('firebase-admin/auth');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const {defineSecret}=require('firebase-functions/params');
const logger=require('firebase-functions/logger');
const {firestoreStore}=require('./shared/store');
const {AppError,need}=require('./shared/errors');
const accounts=require('./features/accounts');
const {createMedia}=require('./features/media');
const app=initializeApp();
const db=getFirestore(app),store=firestoreStore(db,FieldPath),clock=Date.now;
const storage=getStorage(app);
const media=createMedia({file:path=>storage.bucket(process.env.MEDIA_BUCKET||(process.env.FUNCTIONS_EMULATOR==='true'?(process.env.GCLOUD_PROJECT||'demo-instadate2')+'.appspot.com':undefined)).file(path)});
const life=require('./features/lifecycle').feature(store,clock);
const places=require('./features/places').feature(store,clock);
const endpoints={
  ...accounts.feature(store,media,clock),
  ...require('./features/dates').feature(store,places,media,life,clock),
  ...require('./features/wallet').feature(store,clock),
  ...require('./features/chat').feature(store,media,clock),
  ...require('./features/notifications').feature(store,clock),
  ...require('./features/safety').feature(store,life,{delete:u=>getAuth(app).deleteUser(u)},clock),
  searchVenues:places.searchVenues,getVenueDetails:places.getVenueDetails,
  applyForDate:life.applyForDate,inviteToDate:life.inviteToDate,declineInvitation:life.declineInvitation,
  acceptApplicant:life.acceptApplicant,declineAcceptance:life.declineAcceptance,confirmDate:life.confirmDate,
  async tickDemoDates(_u,_x,a){need(demo()&&a.admin,'permission-denied','Emulator admin only.');return life.advanceDue();}
};
const demo=()=>process.env.FUNCTIONS_EMULATOR==='true'&&/^demo-/.test(process.env.GCLOUD_PROJECT??'');
const placesKey=defineSecret('PLACES_API_KEY');
const withPlaces=new Set(['createDate','updateMyDate','searchVenues','getVenueDetails','getMyDate','getMyRelatedDate','listMyDates','listMyInteractions']);
const recover=new Set(['getMyOnboarding','previewDeleteAccount','deleteMyAccount']);
for (const [name,handle] of Object.entries(endpoints)) {
 exports[name]=onCall({region:'asia-southeast1',maxInstances:10,
   ...(!demo()&&withPlaces.has(name)?{secrets:[placesKey]}:{})},async r=>{
   if(!r.auth?.uid)throw new HttpsError('unauthenticated','Sign in first.');
   if((name==='seedMyTestTokens'||name==='tickDemoDates')&&!demo())throw new HttpsError('permission-denied','Emulator only.');
   const data=r.data??{};
   if(typeof data!=='object'||Array.isArray(data))throw new HttpsError('invalid-argument','Expected an object.');
   const actor={admin:r.auth.token.admin===true,authAt:Number(r.auth.token.auth_time)*1000};
   try{
     if(!recover.has(name)){
       const account=await store.get(accounts.accounts(r.auth.uid));
       need(!account||account.status==='active','permission-denied','Account unavailable.');
     }
     return await handle(r.auth.uid,data,actor)??null;
   }catch(e){
     if(e instanceof AppError)throw new HttpsError(e.code,e.message);
     logger.error('Request failed',{name,errorType:e?.name??'unknown',code:e?.code??null});
     throw new HttpsError('internal','Could not complete this action.');
   }
 });
}
exports.advanceDateLifecycle=onSchedule({schedule:'every 1 minutes',region:'asia-southeast1',timeZone:'UTC',maxInstances:1},()=>life.advanceDue());
