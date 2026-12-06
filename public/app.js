import {renderProfile,renderDeletion} from './features/accounts/profile_management/profile_management_module.js';
import {renderNewDate,renderEditDate,renderMyDates} from './features/dating/date_objects/date_objects_module.js';
import {renderDiscovery,renderDatePreview} from './features/dating/date_discovery/date_discovery_module.js';
import {renderInteractions,renderDateDetails,renderGuestProfile} from './features/dating/date_lifecycle/date_lifecycle_module.js';
import {renderChat} from './features/chat/chat_module.js';
import {renderWallet} from './features/payments/token_wallet/token_wallet_module.js';
import {renderInbox} from './features/notifications/notifications_module.js';
import {renderBlock,renderAdmin} from './features/safety/safety_module.js';
import {createClient,useEmulators} from './utils/firebase/firebase-client.js';
import {pageHref,readRoute,safeReturnPath} from './utils/navigation/routes.mjs';
const root=document.querySelector('#page'),nav=document.querySelector('#nav'),status=document.querySelector('#status');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const E=esc;
const T=['Drinks','Meal','Active','Movie / Show','Cultural','Getaway','Extra special','Other'], PAY=['Host pays','Guest pays','Split'], OPEN=['Men','Women','Both'], PRE=['$','$$','$$$'];
let client,user,state,admin=false,version=0,rendering=false,signedOut=false;
let {view,ctx}=readRoute(location.href);
let filter={country:'MY',city:'Kuala Lumpur',...ctx.filters};
const call=(n,d)=>client.call(n,d), rid=()=>crypto.randomUUID();
const btn=(a,label,extra='')=>'<button type="button" data-action="'+E(a)+'" '+extra+'>'+E(label)+'</button>';
const inpt=(k,label,v='',attrs='')=>'<label>'+E(label)+'<input name="'+E(k)+'" value="'+E(v)+'" '+attrs+'></label>';
const select=(k,label,opts,v='',required=false)=>'<label>'+E(label)+'<select name="'+k+'" '+(required?'required':'')+'><option value="">'+(required?'Choose':'Any')+'</option>'+opts.map(x=>'<option '+(x===v?'selected':'')+'>'+E(x)+'</option>').join('')+'</select></label>';
const form=(id,content,button)=>'<form id="'+id+'">'+content+'<div class="actions"><button type="submit">'+E(button)+'</button></div></form>';
const fields=x=>'<div class="fields">'+x+'</div>';
const data=f=>Object.fromEntries(new FormData(f).entries());
const fmt=(ms,z)=>new Date(ms).toLocaleString(undefined,{timeZone:z||'Asia/Kuala_Lumpur',dateStyle:'medium',timeStyle:'short'});
const thumb=(d,i=0)=>'<img class="thumb" alt="" data-date-photo="'+E(d)+'" data-index="'+i+'">';
const tag=t=>t?'<span class="tag">'+E(t)+'</span>':'';
const card=(d,action)=>{
 return '<article class="card">'+(d.host?.photo?thumb(d.dateId):'')+'<h3>'+E(d.customDateType||d.dateType)+'</h3><p>'+E(fmt(d.startsAt,d.timeZone))+' · '+E(d.area)+', '+E(d.city)+'</p><p>'+E(d.host?.displayName||'')+' '+tag(d.whoPays)+tag(d.prestige)+tag(d.openTo)+tag(d.status||d.state)+'</p>'+(d.comment?'<p>'+E(d.comment)+'</p>':'')+btn(action,'Open date','data-id="'+E(d.dateId)+'"')+'</article>';
};
function setNav(){
 if(!user){nav.replaceChildren();return;}
 const links=[['discover','Discovery'],['mine','My Dates'],['applications','Applications'],['invites','Invitations'],['wallet','Wallet'],['inbox','Inbox'],['profile','Profile'],['out','Sign out']];
 if(admin)links.splice(-1,0,['admin','Admin']);
 nav.innerHTML=links.map(([a,b])=>a==='out'?btn(a,b):'<a data-page="'+E(a)+'" href="'+E(pageHref(a))+'"'+(view===a?' aria-current="page"':'')+'>'+E(b)+'</a>').join('');
 if(state?.eligible)call('countUnreadNotifications').then(r=>{const x=nav.querySelector('[data-page="inbox"]');if(x)x.textContent='Inbox'+(r.count?' ('+(r.count>100?'100+':r.count)+')':'');}).catch(()=>{});
}
function screen(v,x={}){
 const destination=pageHref(v,x);
 if(destination===location.pathname+location.search){ctx={...ctx,...x};return render();}
 location.assign(destination);
}
function replace(v,x={}){location.replace(pageHref(v,x));}
function restoreDestination(){
 try {const key='instadate2:return-to',v=sessionStorage.getItem(key);sessionStorage.removeItem(key);return safeReturnPath(v,location.origin);}
 catch{return null;}
}
function rememberDestination(){
 if(signedOut||view==='login')return;
 try{sessionStorage.setItem('instadate2:return-to',pageHref(view,ctx));}catch{}
}
function show(markup){
 const fragment=document.createElement('template');fragment.innerHTML=markup;
 const heading=fragment.content.firstElementChild;
 if(heading?.tagName==='H1'){document.querySelector('#page-title').textContent=heading.textContent;heading.remove();}
 root.replaceChildren(fragment.content);
}
function photo(target,asset){if(target&&asset?.data&&['image/jpeg','image/png','image/webp'].includes(asset.type))target.src='data:'+asset.type+';base64,'+asset.data;}
function loadThumbs(){
 const pending=[...root.querySelectorAll('[data-date-photo]')];
 const observer=new IntersectionObserver(entries=>{
  for(const row of entries)if(row.isIntersecting){const img=row.target;observer.unobserve(img);call('getDateProfilePhoto',{dateId:img.dataset.datePhoto,index:Number(img.dataset.index??0),...(img.dataset.guest?{guestId:img.dataset.guest}:{})}).then(r=>photo(img,r)).catch(()=>img.remove());}
 });
 for(const img of pending)observer.observe(img);
}
function timezoneMoment(local,zone){
 const base=Date.parse(local+'Z');
 if(!Number.isFinite(base))throw new Error('Choose a date and time.');
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const match=[];
 for(let i=-14*60;i<=14*60;i+=15){
   const t=base+i*60000,p=fmt.formatToParts(t).reduce((a,x)=>(a[x.type]=x.value,a),{});
   if(local===p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute)match.push(t);
 }
 if(match.length!==1)throw new Error('That local time is ambiguous or invalid. Choose a different time.');
 return match[0];
}
let venueTimer,venueSeq=0,venueToken;
function attachVenue(){
 const q=root.querySelector('#venueQuery');if(!q)return;venueToken=rid();
 q.addEventListener('input',()=>{
  clearTimeout(venueTimer);const seq=++venueSeq;
  const container=root.querySelector('#suggestions');container.replaceChildren();
  if(q.value.trim().length<3)return;
  venueTimer=setTimeout(async()=>{
   try{
    const results=await call('searchVenues',{input:q.value,sessionToken:venueToken});
    if(!q.isConnected||seq!==venueSeq)return;
    container.innerHTML=results.map(r=>btn('venue',r.label,'data-place="'+E(r.placeId)+'"')).join('')||'No venues found.';
   }catch(e){if(q.isConnected&&seq===venueSeq)status.textContent=e.message;}
  },350);
 });
}
function rowDates(rows,a){return rows.map(d=>card(d,a)).join('')||'<p class="empty">No dates to show.</p>';}
const renderers={profile:renderProfile,deleteConfirm:renderDeletion,discover:renderDiscovery,datePreview:renderDatePreview,
 mine:renderMyDates,newDate:renderNewDate,editDate:renderEditDate,dateDetail:renderDateDetails,
 applications:renderInteractions,invites:renderInteractions,chat:renderChat,wallet:renderWallet,inbox:renderInbox,
 blockConfirm:renderBlock,admin:renderAdmin};
async function render(){
 const seq=++version;status.textContent='';setNav();
 if(!user){
  if(view!=='login'){rememberDestination();replace('login');return;}
  const login=document.querySelector('#sign-in-form');
  if(login)root.replaceChildren(login.content.cloneNode(true));
  return;
 }
 if(!state?.eligible&&!['profile','deleteConfirm'].includes(view)){replace('profile');return;}
 root.innerHTML='<p>Loading…</p>';
 try{
  if(['editDate','guestProfile','chat'].includes(view)&&!ctx.date){
   ctx.date=await call('getMyRelatedDate',{dateId:ctx.dateId});
  }
  const current=()=>seq===version;
  const renderer=renderers[view];
  if(!renderer){replace('discover');return;}
  const html=await renderer({view,ctx,state,user,filter,call,current,useEmulators,
    ui:{E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}});
  if(!current())return;
  show(html);loadThumbs();attachVenue();
 }catch(e){if(seq===version){root.innerHTML='<p class="empty">'+E(e.message)+'</p>';}}
}
function actionForm(title,action,guest=''){
 return form('lifecycle','<input type="hidden" name="call" value="'+E(action)+'"><input type="hidden" name="guestId" value="'+E(guest)+'">'+inpt('message','Optional short note','','maxlength="600"'),title);
}
async function refresh(){state=await call('getMyOnboarding');}
async function click(b){
 const a=b.dataset.action;
 if(['discover','mine','applications','invites','wallet','profile','admin','inbox','newDate'].includes(a))return screen(a);
 if(a==='out'){signedOut=true;restoreDestination();return client.out();}
 if(a==='google')return client.google();
 if(a==='complete'){const r=await call('completeProfile');if(!r.complete)throw new Error('Still needed: '+r.missing.join(', '));await refresh();return screen('discover');}
 if(a==='nextRefs')return screen(view,{before:b.dataset.before});
 if(a==='datePreview')return screen('datePreview',{dateId:b.dataset.id});
 if(a==='dateDetail')return screen('dateDetail',{dateId:b.dataset.id});
 if(a==='editDate')return screen('editDate',{date:ctx.date});
 if(a==='guestProfile')return screen('guestProfile',{date:ctx.date,guestId:b.dataset.guest});
 if(a==='chat')return screen('chat',{date:ctx.date,guestId:b.dataset.guest});
 if(a==='older')return screen('chat',{...ctx,before:JSON.parse(b.dataset.cursor)});
 if(a==='seed'){await call('seedMyTestTokens',{requestId:rid()});return render();}
 if(a==='tick'){await call('tickDemoDates');return render();}
 if(a==='markAll'){await call('markAllNotificationsRead');return render();}
 if(a==='notice'){await call('markNotificationRead',{notificationId:b.dataset.id});return screen('dateDetail',{dateId:b.dataset.date});}
 if(a==='block')return screen('blockConfirm',{targetUid:b.dataset.guest});
 if(a==='confirmBlock'){await call('blockUser',{targetUid:ctx.targetUid,confirmed:true});return screen('mine');}
 if(a==='deletePreview')return screen('deleteConfirm');
 if(a==='confirmDelete'){await call('deleteMyAccount',{confirmed:true});signedOut=true;return client.out();}
 if(a==='moderate'){await call('moderateReport',{reportId:b.dataset.id,action:b.dataset.kind});return render();}
 if(a==='reportDate'||a==='reportProfile'){
    const reason=prompt('Why are you reporting this?');
    if(reason?.trim()){await call('reportAbuse',{kind:a==='reportDate'?'date':'profile',dateId:ctx.date.dateId,guestId:ctx.guestId,reason:reason.slice(0,80),requestId:rid()});status.textContent='Report submitted privately.';}return;
 }
 if(a==='more'){
   const r=await call('listDiscoverableDates',{...filter,after:ctx.cursor});ctx.cursor=r.next;ctx.matching.push(...r.dates);
   const results=root.querySelector('#results');if(r.dates.length){results.querySelector('.empty')?.remove();results.insertAdjacentHTML('beforeend',r.dates.map(d=>card(d,'datePreview')).join(''));}
   root.querySelector('#more').innerHTML=r.next?btn('more','More dates'):'';loadThumbs();return;
 }
 if(a==='venue'){
   const p=await call('getVenueDetails',{placeId:b.dataset.place,sessionToken:venueToken});
   const f=root.querySelector('#date');f.elements.placeId.value=p.placeId;if(p.city&&!f.elements.city.value)f.elements.city.value=p.city;
   if(p.timeZone)f.elements.timeZone.value=p.timeZone;
   root.querySelector('#chosenVenue').textContent=[p.venue,p.address].filter(Boolean).join(' · ');root.querySelector('#suggestions').replaceChildren();venueToken=rid();return;
 }
}
async function submit(f){
 const x=data(f);
 if(f.id==='auth')return client[x.mode](x.email,x.password);
 if(f.id==='age'){
   await call(state.registered?'updateBirthYear':'initializeAccount',{birthYear:Number(x.birthYear)});await refresh();return screen(state.eligible&&!state.complete?'profile':state.eligible?'discover':'profile');
 }
 if(f.id==='profile'){
   const photos=[...(state.draft?.photos??[])];for(let i=0;i<3;i++)if(x['photo'+i]?.size)photos[i]=await client.upload(x['photo'+i]);
   const profile=Object.fromEntries(Object.entries(x).filter(([k])=>!k.startsWith('photo')));
   await call(state.complete?'updateMyProfile':'saveProfileDraft',{profile:{...profile,photos:photos.filter(Boolean)}});await refresh();return render();
 }
 if(f.id==='filters'){
   const {from,to,...rest}=x;filter={...rest,fromDisplay:from,toDisplay:to};
   if(from)filter.from=Date.parse(from+'T00:00:00+08:00')-1;
   if(to)filter.to=Date.parse(to+'T23:59:59+08:00');
   return screen('discover',{filters:filter});
 }
 if(f.id==='date'){
   const date={...x,startsAt:timezoneMoment(x.localTime,x.timeZone)};
   const r=await call(view==='editDate'?'updateMyDate':'createDate',{date,dateId:ctx.date?.dateId,requestId:f.dataset.requestId??=rid()});
   return screen('dateDetail',{dateId:r.dateId??ctx.date.dateId});
 }
 if(f.id==='lifecycle'){
   const r=await call(x.call,{dateId:ctx.date.dateId,guestId:x.guestId||undefined,message:x.message,requestId:f.dataset.requestId??=rid()});
   return screen('dateDetail',{dateId:ctx.date.dateId});
 }
 if(f.id==='invite'){await call('inviteToDate',{dateId:ctx.date.dateId,guestId:x.guestId,message:x.message,requestId:f.dataset.requestId??=rid()});return render();}
 if(f.id==='completed'){
   const photoId=x.photo?.size?await client.upload(x.photo):null;
   await call('postCompletedDateEntry',{dateId:ctx.date.dateId,guestId:ctx.guestId,text:x.text,photoId});return render();
 }
 if(f.id==='reportMessage'){
   await call('reportAbuse',{kind:'message',dateId:ctx.date.dateId,guestId:ctx.guestId,messageId:x.messageId,reason:x.reason,requestId:f.dataset.requestId??=rid()});status.textContent='Report submitted privately.';return;
 }
 if(f.id==='packs'){await call('setTokenPacks',{packs:JSON.parse(x.packs)});return render();}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||rendering)return;
 if(!b.dataset.action&&!b.dataset.photoMessage&&!b.dataset.reportMessage)return;
 try{
   rendering=true;b.disabled=true;
   if(b.dataset.photoMessage){
     const m=await call('getDateMessagePhoto',{dateId:ctx.date.dateId,guestId:ctx.guestId,messageId:b.dataset.photoMessage});const img=document.createElement('img');img.alt='Photo shared in the date thread';photo(img,m);b.replaceWith(img);
   }else if(b.dataset.reportMessage){root.querySelector('[name="messageId"]').value=b.dataset.reportMessage;root.querySelector('[name="reason"]').focus();}
   else await click(b);
 }catch(err){status.textContent=err.message;}finally{rendering=false;b.disabled=false;}
});
root.addEventListener('submit',async e=>{
 e.preventDefault();if(rendering)return;const f=e.target;const b=f.querySelector('button[type=submit]');
 try{rendering=true;if(b)b.disabled=true;await submit(f);}catch(err){status.textContent=err.message;}finally{rendering=false;if(b)b.disabled=false;}
});
try{
 client=createClient();
 client.observe(async u=>{
   user=u;state=null;admin=false;
   if(u){
     try{
       await refresh();admin=(await u.getIdTokenResult()).claims.admin===true;
       if(state.draft?.city&&!ctx.filters){filter.city=state.draft.city;filter.country=state.draft.country||'MY';}
       if(view==='login'){
         const destination=restoreDestination();
         if(state.eligible&&destination){location.replace(destination);return;}
         replace(state.eligible?'discover':'profile');return;
       }
     }catch(e){status.textContent=e.message;return;}
   }
   await render();
 });
}catch(e){root.textContent=e.message;}
