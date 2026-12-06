'use strict';
const {need,id}=require('../../shared/errors');
const mimes={ 'image/jpeg':b=>b[0]===0xff&&b[1]===0xd8&&b[2]===0xff,
'image/png':b=>b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
'image/webp':b=>b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'};
const max=2*1024*1024;
function createMedia(bucket){
 const file=(u,p)=>bucket.file('uploads/'+id(u)+'/'+id(p));
 async function load(u,p){
   try{
     const f=file(u,p),[m]=await f.getMetadata();
     if(!Object.hasOwn(mimes,m.contentType)||Number(m.size)>max||Number(m.size)<8)return null;
     const [b]=await f.download();
     return b.length<=max&&mimes[m.contentType](b)?{data:b.toString('base64'),type:m.contentType}:null;
   }catch(e){if(Number(e.code)===404)return null;throw e;}
 }
 return {check:async(u,p)=>!!await load(u,p),
   read:async(u,p)=>{const photo=await load(u,p);need(photo,'not-found','Photo unavailable.');return photo;}};
}
module.exports={createMedia};
