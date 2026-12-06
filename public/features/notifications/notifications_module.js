export async function renderInbox({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const n=await call('listMyNotifications');
   html='<h1>Inbox</h1>'+btn('markAll','Mark all as read')+n.map(x=>'<article class="card '+(x.data.readAt?'':'notice-unread')+'"><p>'+E(x.data.type.replaceAll('_',' '))+(x.data.deadline?' · Confirm by '+E(fmt(x.data.deadline)):'')+'</p>'+btn('notice','Open','data-id="'+E(x.id)+'" data-date="'+E(x.data.dateId)+'"')+'</article>').join('');

 return html;
}
