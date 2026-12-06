import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,connectAuthEmulator,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,GoogleAuthProvider,signInWithPopup,signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {getFunctions,connectFunctionsEmulator,httpsCallable} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js';
import {getStorage,connectStorageEmulator,ref,uploadBytes} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js';
import {useEmulators,firebaseConfig} from './firebase-config.js';
export {useEmulators};
export function createClient(){
 if(!firebaseConfig)throw new Error('This draft is not configured for hosted use. Start the Firebase emulators locally.');
 const app=initializeApp(firebaseConfig),auth=getAuth(app),functions=getFunctions(app,'asia-southeast1'),storage=getStorage(app);
 if(useEmulators){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFunctionsEmulator(functions,'127.0.0.1',5001);connectStorageEmulator(storage,'127.0.0.1',9199);}
 return {auth,observe:fn=>onAuthStateChanged(auth,fn),register:(e,p)=>createUserWithEmailAndPassword(auth,e,p),signIn:(e,p)=>signInWithEmailAndPassword(auth,e,p),google:()=>signInWithPopup(auth,new GoogleAuthProvider()),out:()=>signOut(auth),
  call:(name,data={})=>httpsCallable(functions,name)(data).then(r=>r.data),
  async upload(file){
   if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024)throw new Error('Choose a JPEG, PNG, or WebP up to 2 MB.');
   const id=crypto.randomUUID();await uploadBytes(ref(storage,'uploads/'+auth.currentUser.uid+'/'+id),file,{contentType:file.type});return id;
  }};
}
