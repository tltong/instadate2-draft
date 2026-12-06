'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const {getStorage}=require('firebase-admin/storage');
const {getAuth}=require('firebase-admin/auth');
const {firestoreStore}=require('./firestore');
const {createMedia}=require('./media');
function createFirebaseServices(){
  const app=initializeApp(),storage=getStorage(app);
  const media=createMedia({
    file:path=>storage.bucket(process.env.MEDIA_BUCKET||
      (process.env.FUNCTIONS_EMULATOR==='true'?(process.env.GCLOUD_PROJECT||'demo-instadate2')+'.appspot.com':undefined)).file(path)
  });
  return {
    store:firestoreStore(getFirestore(app),FieldPath),
    media,
    auth:{delete:uid=>getAuth(app).deleteUser(uid)}
  };
}
module.exports={createFirebaseServices};
