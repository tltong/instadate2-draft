import {chatView} from './components/chat-view.js';
export async function renderChat({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const d=ctx.date,t=await call('listDateMessages',{dateId:d.dateId,guestId:ctx.guestId,before:ctx.before});
   html='<h1>Date thread</h1><p class="fine">Notes are attached to date actions. This isn’t an open chat.</p>'+chatView(t,user.uid)+(t.next?btn('older','Older messages','data-cursor="'+E(JSON.stringify(t.next))+'"'):'')+
    (d.state==='completed'&&(!d.viewerIsHost||d.selectedGuest===ctx.guestId)?form('completed',inpt('text','One post-date message','','required maxlength="600"')+'<label>Optional photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>','Post entry'):'')+
    form('reportMessage',inpt('messageId','Message ID (copy using Report beside a message)','','required')+inpt('reason','Reason','','required'),'Report message');

 return html;
}
