import {createClient,useEmulators} from './firebase-client.js';
import {chatView} from './components/chat-view.js';
const root=document.querySelector('#page'),nav=document.querySelector('#nav'),status=document.querySelector('#status');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const E=esc;
const T=['Drinks','Meal','Active','Movie / Show','Cultural','Getaway','Extra special','Other'], PAY=['Host pays','Guest pays','Split'], OPEN=['Men','Women','Both'], PRE=['$','$$','$$$'];
let client,user,state,admin=false,view='discover',ctx={},version=0,filter={country:'MY',city:'Kuala Lumpur'},rendering=false;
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
 nav.innerHTML=links.map(([a,b])=>btn(a,b)).join('');
 if(state?.eligible)call('countUnreadNotifications').then(r=>{const x=nav.querySelector('[data-action="inbox"]');if(x)x.textContent='Inbox'+(r.count?' ('+(r.count>100?'100+':r.count)+')':'');}).catch(()=>{});
}
function screen(v,x={}){view=v;ctx=x;return render();}
function photo(target,asset){if(target&&asset?.data&&['image/jpeg','image/png','image/webp'].includes(asset.type))target.src='data:'+asset.type+';base64,'+asset.data;}
function loadThumbs(){
 const pending=[...root.querySelectorAll('[data-date-photo]')];
 const observer=new IntersectionObserver(entries=>{
  for(const row of entries)if(row.isIntersecting){const img=row.target;observer.unobserve(img);call('getDateProfilePhoto',{dateId:img.dataset.datePhoto,index:Number(img.dataset.index??0),...(img.dataset.guest?{guestId:img.dataset.guest}:{})}).then(r=>photo(img,r)).catch(()=>img.remove());}
 });
 for(const img of pending)observer.observe(img);
}
function profileForm(){
 let p=state.draft||{};
 return '<h1>Profile</h1><p class="fine">Your invite ID: '+E(user.uid)+'</p>'+form('age',fields(inpt('birthYear','Private birth year',state.birthYear??'','type="number" required min="1900"'))+(state.eligible?'':'<p>Choose a birth year to check eligibility. You must turn 19 or older this calendar year.</p>'),state.registered?'Update birth year':'Finish registration')+
 (state.eligible?form('profile',fields(inpt('fullName','Full name (private)',p.fullName)+inpt('displayName','Display name',p.displayName)+select('gender','Gender',['Man','Woman','Other'],p.gender)+inpt('country','Country code (e.g. MY)',p.country)+inpt('city','City',p.city)+inpt('height','Height (cm)',p.height??'','type="number"')+
 ['education','occupation','religion','datingPreference','aboutMe'].map(k=>inpt(k,k.replace(/([A-Z])/g,' $1').replace(/^./,x=>x.toUpperCase()),p[k])).join(''))+
 '<p class="fine">Other eligible members can see the optional dating details you fill in. Your full name and birth year are private.</p><div class="fields">'+[0,1,2].map(i=>'<label>'+ (i?'Photo '+(i+1):'Main photo')+' '+(p.photos?.[i]?'(saved)':'')+'<input type="file" name="photo'+i+'" accept="image/jpeg,image/png,image/webp"></label>').join('')+'</div>',
 state.complete?'Save profile':'Save profile draft')+
 (!state.complete?btn('complete','Complete profile','class="primary"'):''):'')+
 (state.registered?'<section class="panel"><h2>Account deletion</h2>'+btn('deletePreview','Review account deletion')+'</section>':'');
}
function dateForm(d={}){
 let local='';
 if(d.startsAt){const x=new Intl.DateTimeFormat('en-CA',{timeZone:d.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d.startsAt).reduce((a,p)=>(a[p.type]=p.value,a),{});local=x.year+'-'+x.month+'-'+x.day+'T'+x.hour+':'+x.minute;}
 return '<h1>'+(d.dateId?'Edit date':'Create date')+'</h1>'+form('date',fields(inpt('country','Host profile country',state.draft?.country??'MY','readonly required')+
 inpt('city','Venue city',d.city??state.draft?.city??'','required')+inpt('area','Area shown in Discovery',d.area??'','required')+
 inpt('localTime','Local date and time at venue',local,'type="datetime-local" required')+inpt('timeZone','Venue time zone',d.timeZone??(state.draft?.country==='MY'?'Asia/Kuala_Lumpur':''),'required')+
 select('dateType','Date Type',T,d.dateType,true)+inpt('customDateType','Custom type (if Other)',d.customDateType)+
 select('whoPays','Who Pays',PAY,d.whoPays,true)+select('openTo','Open To',OPEN,d.openTo,true)+select('prestige','Prestige',PRE,d.prestige,true)+inpt('comment','Other Comments (shown in Discovery)',d.comment))+
 '<label>Find venue<input id="venueQuery" autocomplete="off"></label><p id="suggestions"></p><p id="chosenVenue">'+E(d.venue?.venue||d.placeId||'Choose a venue from search results.')+'</p><input type="hidden" name="placeId" value="'+E(d.placeId??'')+'"><small>Venue search by Google Maps</small>',d.dateId?'Save changes':'Create date');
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
async function render(){
 const seq=++version;status.textContent='';setNav();
 if(!user){
  root.innerHTML='<h1>Make a real date</h1><p>Find a date offer with a time and a place.</p>'+form('auth',fields(inpt('email','Email','','type="email" required')+inpt('password','Password','','type="password" required minlength="6"'))+'<label>Mode<select name="mode"><option value="signIn">Sign in</option><option value="register">Create account</option></select></label>','Continue')+btn('google','Continue with Google');return;
 }
 if(!state?.eligible&&!['profile','deleteConfirm'].includes(view))view='profile';
 root.innerHTML='<p>Loading…</p>';
 try{
  let html='';
  if(view==='profile')html=profileForm();
  if(view==='discover'){
   const r=await call('listDiscoverableDates',filter);
   if(seq!==version)return;ctx.cursor=r.next;ctx.matching=r.dates;
   html='<h1>Discovery</h1>'+form('filters',fields(inpt('city','City',filter.city,'required')+inpt('country','Country code',filter.country,'required maxlength="2"')+
     inpt('from','From',filter.fromDisplay||'','type="date"')+inpt('to','To',filter.toDisplay||'','type="date"')+
     select('dateType','Date Type',T,filter.dateType)+select('whoPays','Who Pays',PAY,filter.whoPays)+select('prestige','Prestige',PRE,filter.prestige)+select('openTo','Open To',OPEN,filter.openTo)),
     'Filter')+'<div id="results" class="grid">'+rowDates(r.dates,'datePreview')+'</div><div id="more">'+(r.next?btn('more','More dates'):'')+'</div>';
  }
  if(view==='mine'){
   const r=await call('listMyDates',{before:ctx.before});
   html='<h1>My Dates</h1>'+(state.complete?btn('newDate','Create date'):'<p>Complete your profile to create dates.</p>')+'<div class="grid">'+rowDates(r.dates,'dateDetail')+'</div>'+(r.next?btn('nextRefs','Next page','data-before="'+E(r.next)+'"'):'');
  }
  if(view==='applications'||view==='invites'){
   const r=await call('listMyInteractions',{before:ctx.before});
   const dates=r.dates.filter(d=>view==='invites'?['invited','invite_declined'].includes(d.status):!['invited','invite_declined'].includes(d.status));
   html='<h1>'+(view==='invites'?'Invitations':'Applications')+'</h1><div class="grid">'+rowDates(dates,'dateDetail')+'</div>'+(r.next?btn('nextRefs','Next page','data-before="'+E(r.next)+'"'):'');
  }
  if(view==='newDate')html=dateForm();
  if(view==='editDate')html=dateForm(ctx.date);
  if(view==='datePreview'){
   const d=ctx.date, profile=await call('getDiscoveryHostProfile',{dateId:d.dateId});
   if(seq!==version)return;
   html='<h1>'+E(d.customDateType||d.dateType)+'</h1><div class="panel">'+
   '<p>'+E(fmt(d.startsAt,d.timeZone))+' · '+E(d.area)+', '+E(d.city)+'</p><p>'+tag(d.whoPays)+tag(d.openTo)+tag(d.prestige)+tag(d.status)+'</p><p>'+E(d.comment)+'</p>'+
   '<h2>'+E(profile.displayName)+'</h2><div class="gallery">'+profile.photos.map(i=>'<img alt="Host profile photo '+(i+1)+'" data-date-photo="'+E(d.dateId)+'" data-index="'+i+'">').join('')+'</div>'+
   '<p>'+E([profile.gender,profile.country,profile.city,profile.height&&profile.height+' cm',profile.education,profile.occupation,profile.religion,profile.datingPreference].filter(Boolean).join(' · '))+'</p><p>'+E(profile.aboutMe)+'</p></div>'+
   (state.complete&&(!d.status||['invited','invite_declined'].includes(d.status))?actionForm('Apply','applyForDate'):(!state.complete?'<p>Complete your profile to apply.</p>':btn('dateDetail','See your application','data-id="'+E(d.dateId)+'"')))+
   (d.status==='invited'?actionForm('Decline invitation','declineInvitation'):'')+btn('reportDate','Report listing');
  }
  if(view==='dateDetail'){
   const d=await call('getMyRelatedDate',{dateId:ctx.dateId});if(seq!==version)return;ctx.date=d;
   html='<h1>'+E(d.customDateType||d.dateType)+'</h1><p>'+E(fmt(d.startsAt,d.timeZone))+' · '+E(d.area)+' '+tag(d.state)+tag(d.status)+'</p><p>'+E(d.venue?.venue||'')+' '+E(d.venue?.address||'')+'</p><p>'+E(d.comment)+'</p>';
   if(d.viewerIsHost){
     if(!d.locked&&['active','applied'].includes(d.state))html+=btn('editDate','Edit date');
     if(['active','applied','accepted','confirmed'].includes(d.state)&&Date.now()<d.startsAt)html+=actionForm('Cancel date','cancelDate');
     if(['active','applied'].includes(d.state))html+=form('invite',inpt('guestId','Invite by account ID','','required')+inpt('message','Optional note'),'Invite');
     const r=await call('listDateApplicants',{dateId:d.dateId});
     for(const p of r.items){
       html+='<article class="card"><strong>'+E(p.displayName)+'</strong> '+tag(p.status)+'<div class="actions">'+btn('guestProfile','View profile','data-guest="'+E(p.guestId)+'"')+btn('chat','View thread','data-guest="'+E(p.guestId)+'"')+'</div>'+
        (p.status==='applied'&&['active','applied'].includes(d.state)?actionForm('Accept for 1 token','acceptApplicant',p.guestId):'')+'</article>';
     }
   }else{
     if(d.state==='accepted'&&d.status==='accepted')html+='<p>Confirm by '+E(fmt(d.cutoff,d.timeZone))+'.</p>'+actionForm('Confirm for 1 token','confirmDate')+actionForm('Decline','declineAcceptance');
     if(d.state==='confirmed'&&d.status==='confirmed')html+=actionForm('Cancel date','cancelDate');
     if(d.status==='invited'&&['active','applied'].includes(d.state))html+=actionForm('Apply','applyForDate')+actionForm('Decline invitation','declineInvitation');
     html+=btn('chat','View thread','data-guest="'+E(user.uid)+'"')+btn('block','Review block','data-guest="'+E(d.hostUid)+'"')+btn('reportDate','Report date');
   }
  }
  if(view==='guestProfile'){
   const p=await call('getApplicantProfile',{dateId:ctx.date.dateId,guestId:ctx.guestId});
   html='<h1>'+E(p.displayName)+'</h1><div class="gallery">'+p.photos.map((_,i)=>'<img alt="Applicant profile photo '+(i+1)+'" data-guest="'+E(ctx.guestId)+'" data-date-photo="'+E(ctx.date.dateId)+'" data-index="'+i+'">').join('')+'</div><p>'+E([p.gender,p.city,p.education,p.occupation,p.religion,p.datingPreference].filter(Boolean).join(' · '))+'</p><p>'+E(p.aboutMe)+'</p>'+btn('block','Review block','data-guest="'+E(ctx.guestId)+'"')+btn('reportProfile','Report profile');
  }
  if(view==='chat'){
   const d=ctx.date,t=await call('listDateMessages',{dateId:d.dateId,guestId:ctx.guestId,before:ctx.before});
   html='<h1>Date thread</h1><p class="fine">Notes are attached to date actions. This isn’t an open chat.</p>'+chatView(t,user.uid)+(t.next?btn('older','Older messages','data-cursor="'+E(JSON.stringify(t.next))+'"'):'')+
    (d.state==='completed'&&(!d.viewerIsHost||d.selectedGuest===ctx.guestId)?form('completed',inpt('text','One post-date message','','required maxlength="600"')+'<label>Optional photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>','Post entry'):'')+
    form('reportMessage',inpt('messageId','Message ID (copy using Report beside a message)','','required')+inpt('reason','Reason','','required'),'Report message');
  }
  if(view==='wallet'){
   const [w,tx,p]=await Promise.all([call('getMyTokenWallet'),call('listMyTokenTransactions'),call('listTokenPacks')]);
   html='<h1>Token Wallet</h1><p><strong>'+E(w.balance)+'</strong> tokens</p><p>Live checkout is disabled. These are design prices only.</p><div class="grid">'+p.map(x=>'<div class="card">'+E(x.tokens)+' token(s) · US$'+(x.amountMinor/100).toFixed(2)+'</div>').join('')+'</div>'+
    (useEmulators?btn('seed','Add 20 test tokens'):'')+'<h2>History</h2>'+tx.map(x=>'<p>'+E(x.data.amount)+' · '+E(x.data.reason)+'</p>').join('');
  }
  if(view==='inbox'){
   const n=await call('listMyNotifications');
   html='<h1>Inbox</h1>'+btn('markAll','Mark all as read')+n.map(x=>'<article class="card '+(x.data.readAt?'':'notice-unread')+'"><p>'+E(x.data.type.replaceAll('_',' '))+(x.data.deadline?' · Confirm by '+E(fmt(x.data.deadline)):'')+'</p>'+btn('notice','Open','data-id="'+E(x.id)+'" data-date="'+E(x.data.dateId)+'"')+'</article>').join('');
  }
  if(view==='blockConfirm'){
   const p=await call('previewBlock',{targetUid:ctx.targetUid});
   html='<h1>Block this person?</h1><p>You won’t be able to contact each other. '+p.dates.length+' confirmed date(s) will be cancelled; only the other participant gets a token back.</p>'+btn('confirmBlock','Confirm block');
  }
  if(view==='deleteConfirm'){
   const p=await call('previewDeleteAccount');
   html='<h1>Delete account?</h1><p>'+p.dates.length+' confirmed date(s) will be cancelled and '+p.tokenBalance+' unused tokens will be lost. Your dating profile disappears.</p><p>Sign in again first if your session is more than five minutes old.</p>'+btn('confirmDelete','Permanently delete account');
  }
  if(view==='admin'){
   const r=await call('listReports'),p=await call('listTokenPacks');
   html='<h1>Admin</h1><h2>Token packs</h2>'+form('packs','<label>Pack JSON<textarea name="packs" rows="8">'+E(JSON.stringify(p,null,2))+'</textarea></label>','Save pack defaults')+
    '<h2>Reports</h2>'+r.map(x=>'<article class="card"><p>'+E(x.data.kind)+' · '+E(x.data.reason)+' · '+E(x.data.status)+'</p><p>'+E(x.data.description||x.data.source?.text||'')+'</p>'+['dismiss','hide','suspend'].map(a=>btn('moderate',a,'data-id="'+E(x.id)+'" data-kind="'+a+'"')).join(' ')+'</article>').join('');
   if(useEmulators)html+=btn('tick','Process due dates now');
  }
  if(seq!==version)return;
  root.innerHTML=html;loadThumbs();attachVenue();
 }catch(e){if(seq===version){root.innerHTML='<p class="empty">'+E(e.message)+'</p>';}}
}
function actionForm(title,action,guest=''){
 return form('lifecycle','<input type="hidden" name="call" value="'+E(action)+'"><input type="hidden" name="guestId" value="'+E(guest)+'">'+inpt('message','Optional short note','','maxlength="600"'),title);
}
async function refresh(){state=await call('getMyOnboarding');}
async function click(b){
 const a=b.dataset.action;
 if(['discover','mine','applications','invites','wallet','profile','admin','inbox','newDate'].includes(a))return screen(a);
 if(a==='out')return client.out();
 if(a==='google')return client.google();
 if(a==='complete'){const r=await call('completeProfile');if(!r.complete)throw new Error('Still needed: '+r.missing.join(', '));await refresh();return screen('discover');}
 if(a==='nextRefs')return screen(view,{before:b.dataset.before});
 if(a==='datePreview')return screen('datePreview',{date:ctx.matching.find(d=>d.dateId===b.dataset.id)});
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
 if(a==='confirmDelete'){await call('deleteMyAccount',{confirmed:true});return client.out();}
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
   return screen('discover');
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
   if(u){try{await refresh();admin=(await u.getIdTokenResult()).claims.admin===true;if(state.draft?.city){filter.city=state.draft.city;filter.country=state.draft.country||'MY';}}catch(e){status.textContent=e.message;}}
   view=u&&!state?.eligible?'profile':'discover';await render();
 });
}catch(e){root.textContent=e.message;}
