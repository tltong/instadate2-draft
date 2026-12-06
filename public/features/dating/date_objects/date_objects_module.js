function dateForm({state,ui},d={}){
 const {E,form,fields,inpt,select,btn,T,PAY,OPEN,PRE}=ui;
 let local='';
 if(d.startsAt){const x=new Intl.DateTimeFormat('en-CA',{timeZone:d.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d.startsAt).reduce((a,p)=>(a[p.type]=p.value,a),{});local=x.year+'-'+x.month+'-'+x.day+'T'+x.hour+':'+x.minute;}
 return '<h1>'+(d.dateId?'Edit date':'Create date')+'</h1>'+form('date',fields(inpt('country','Host profile country',state.draft?.country??'MY','readonly required')+
 inpt('city','Venue city',d.city??state.draft?.city??'','required')+inpt('area','Area shown in Discovery',d.area??'','required')+
 inpt('localTime','Local date and time at venue',local,'type="datetime-local" required')+inpt('timeZone','Venue time zone',d.timeZone??(state.draft?.country==='MY'?'Asia/Kuala_Lumpur':''),'required')+
 select('dateType','Date Type',T,d.dateType,true)+inpt('customDateType','Custom type (if Other)',d.customDateType)+
 select('whoPays','Who Pays',PAY,d.whoPays,true)+select('openTo','Open To',OPEN,d.openTo,true)+select('prestige','Prestige',PRE,d.prestige,true)+inpt('comment','Other Comments (shown in Discovery)',d.comment))+
 '<label>Find venue<input id="venueQuery" autocomplete="off"></label><p id="suggestions"></p><p id="chosenVenue">'+E(d.venue?.venue||d.placeId||'Choose a venue from search results.')+'</p><input type="hidden" name="placeId" value="'+E(d.placeId??'')+'"><small>Venue search by Google Maps</small>',d.dateId?'Save changes':'Create date');
}

export const renderNewDate=runtime=>dateForm(runtime);
export const renderEditDate=runtime=>dateForm(runtime,runtime.ctx.date);

export async function renderMyDates({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const r=await call('listMyDates',{before:ctx.before});
   html='<h1>My Dates</h1>'+(state.complete?btn('newDate','Create date'):'<p>Complete your profile to create dates.</p>')+'<div class="grid">'+rowDates(r.dates,'dateDetail')+'</div>'+(r.next?btn('nextRefs','Next page','data-before="'+E(r.next)+'"'):'');

 return html;
}
