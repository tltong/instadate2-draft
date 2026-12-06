export function renderProfile({state,user,ui}){
 const {E,form,fields,inpt,select,btn}=ui;
 let p=state.draft||{};
 return '<h1>Profile</h1><p class="fine">Your invite ID: '+E(user.uid)+'</p>'+form('age',fields(inpt('birthYear','Private birth year',state.birthYear??'','type="number" required min="1900"'))+(state.eligible?'':'<p>Choose a birth year to check eligibility. You must turn 19 or older this calendar year.</p>'),state.registered?'Update birth year':'Finish registration')+
 (state.eligible?form('profile',fields(inpt('fullName','Full name (private)',p.fullName)+inpt('displayName','Display name',p.displayName)+select('gender','Gender',['Man','Woman','Other'],p.gender)+inpt('country','Country code (e.g. MY)',p.country)+inpt('city','City',p.city)+inpt('height','Height (cm)',p.height??'','type="number"')+
 ['education','occupation','religion','datingPreference','aboutMe'].map(k=>inpt(k,k.replace(/([A-Z])/g,' $1').replace(/^./,x=>x.toUpperCase()),p[k])).join(''))+
 '<p class="fine">Other eligible members can see the optional dating details you fill in. Your full name and birth year are private.</p><div class="fields">'+[0,1,2].map(i=>'<label>'+ (i?'Photo '+(i+1):'Main photo')+' '+(p.photos?.[i]?'(saved)':'')+'<input type="file" name="photo'+i+'" accept="image/jpeg,image/png,image/webp"></label>').join('')+'</div>',
 state.complete?'Save profile':'Save profile draft')+
 (!state.complete?btn('complete','Complete profile','class="primary"'):''):'')+
 (state.registered?'<section class="panel"><h2>Account deletion</h2>'+btn('deletePreview','Review account deletion')+'</section>':'');
}

export async function renderDeletion({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const p=await call('previewDeleteAccount');
   html='<h1>Delete account?</h1><p>'+p.dates.length+' confirmed date(s) will be cancelled and '+p.tokenBalance+' unused tokens will be lost. Your dating profile disappears.</p><p>Sign in again first if your session is more than five minutes old.</p>'+btn('confirmDelete','Permanently delete account');

 return html;
}
