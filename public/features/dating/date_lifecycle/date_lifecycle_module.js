export async function renderInteractions({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const r=await call('listMyInteractions',{before:ctx.before});
   const dates=r.dates.filter(d=>view==='invites'?['invited','invite_declined'].includes(d.status):!['invited','invite_declined'].includes(d.status));
   html='<h1>'+(view==='invites'?'Invitations':'Applications')+'</h1><div class="grid">'+rowDates(dates,'dateDetail')+'</div>'+(r.next?btn('nextRefs','Next page','data-before="'+E(r.next)+'"'):'');

 return html;
}

export async function renderDateDetails({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const d=await call('getMyRelatedDate',{dateId:ctx.dateId});if(!current())return "";ctx.date=d;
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

 return html;
}

export async function renderGuestProfile({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const p=await call('getApplicantProfile',{dateId:ctx.date.dateId,guestId:ctx.guestId});
   html='<h1>'+E(p.displayName)+'</h1><div class="gallery">'+p.photos.map((_,i)=>'<img alt="Applicant profile photo '+(i+1)+'" data-guest="'+E(ctx.guestId)+'" data-date-photo="'+E(ctx.date.dateId)+'" data-index="'+i+'">').join('')+'</div><p>'+E([p.gender,p.city,p.education,p.occupation,p.religion,p.datingPreference].filter(Boolean).join(' · '))+'</p><p>'+E(p.aboutMe)+'</p>'+btn('block','Review block','data-guest="'+E(ctx.guestId)+'"')+btn('reportProfile','Report profile');

 return html;
}
