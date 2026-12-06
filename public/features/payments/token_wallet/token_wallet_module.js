export async function renderWallet({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const [w,tx,p]=await Promise.all([call('getMyTokenWallet'),call('listMyTokenTransactions'),call('listTokenPacks')]);
   html='<h1>Token Wallet</h1><p><strong>'+E(w.balance)+'</strong> tokens</p><p>Live checkout is disabled. These are design prices only.</p><div class="grid">'+p.map(x=>'<div class="card">'+E(x.tokens)+' token(s) · US$'+(x.amountMinor/100).toFixed(2)+'</div>').join('')+'</div>'+
    (useEmulators?btn('seed','Add 20 test tokens'):'')+'<h2>History</h2>'+tx.map(x=>'<p>'+E(x.data.amount)+' · '+E(x.data.reason)+'</p>').join('');

 return html;
}
