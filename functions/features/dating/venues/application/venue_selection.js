'use strict';
const {need,str}=require('../../../../shared/errors');
const {accounts,profiles,requireComplete}=require('../../../accounts/onboarding/onboarding_module');
const FIXTURE={placeId:'demo-kuala-lumpur-cafe',venue:'Demo Café (fictional)',city:'Kuala Lumpur',country:'MY',timeZone:'Asia/Kuala_Lumpur'};
function feature(store,clock){
 const fixture=()=>process.env.FUNCTIONS_EMULATOR==='true'&&/^demo-/.test(process.env.GCLOUD_PROJECT??'');
 async function api(url,method,mask,data){
   need(process.env.PLACES_API_KEY,'failed-precondition','Configure a server-side Google Places key.');
   const res=await fetch(url,{method,signal:AbortSignal.timeout(7000),headers:{'content-type':'application/json','x-goog-api-key':process.env.PLACES_API_KEY,'x-goog-fieldmask':mask},...(data?{body:JSON.stringify(data)}:{})});
   need(res.ok,'unavailable','Venue lookup is temporarily unavailable.');
   return res.json();
 }
 const get=async (u,{placeId,sessionToken},lookup=true)=>{
   const a=await store.get(accounts(u));requireComplete(a,clock());
   const p=await store.get(profiles(u)); const country=p?.country;
   str(placeId,300);
   if(fixture()&&placeId===FIXTURE.placeId)return FIXTURE;
   const q=sessionToken?'?sessionToken='+encodeURIComponent(str(sessionToken,64)):'';
   const d=await api('https://places.googleapis.com/v1/places/'+encodeURIComponent(placeId)+q,'GET','id,displayName,formattedAddress,addressComponents');
   const c=kind=>d.addressComponents?.find(c=>c.types.includes(kind));
   need(c('country')?.shortText===country,'invalid-argument','Choose a venue in your profile country.');
   // Persist Place ID only as Google venue data. The city/area and zone used for
   // Discovery are supplied/confirmed separately in date creation.
   return {placeId:d.id,venue:d.displayName?.text??'',address:d.formattedAddress??'',city:c('locality')?.longText??c('administrative_area_level_2')?.longText??'',country};
 };
 return {
   searchVenues:async(u,{input,sessionToken})=>{
     requireComplete(await store.get(accounts(u)),clock());const p=await store.get(profiles(u));
     const q=str(input,150);if(q.length<3)return [];
     if(fixture())return [{placeId:FIXTURE.placeId,label:FIXTURE.venue}];
     const data=await api('https://places.googleapis.com/v1/places:autocomplete','POST','suggestions.placePrediction.placeId,suggestions.placePrediction.text.text',{input:q,includedRegionCodes:[p.country.toLowerCase()],sessionToken:str(sessionToken,64)});
     return (data.suggestions??[]).flatMap(s=>s.placePrediction?[{placeId:s.placePrediction.placeId,label:s.placePrediction.text.text}]:[]);
   },
   getVenueDetails:get,
   resolveVenueForDate:get,
   // Use current detail fields for the accepted guest, with authorization done by the date feature.
   venueForGuest:async placeId=>{
     if(fixture()&&placeId===FIXTURE.placeId)return FIXTURE;
     const d=await api('https://places.googleapis.com/v1/places/'+encodeURIComponent(placeId),'GET','displayName,formattedAddress');
     return {venue:d.displayName?.text??'',address:d.formattedAddress??''};
   }
 };
}
module.exports={feature};
