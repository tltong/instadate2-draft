const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function chatView(thread,me){
 return '<div class="thread" aria-label="Date conversation">'+(thread.messages.slice().reverse().map(m=>
  '<article class="bubble '+(m.actor===me?'mine':'')+'"><small>'+escape(m.actor===me?'You':'Other participant')+' · '+escape(m.type.replaceAll('_',' '))+' · '+escape(new Date(m.at).toLocaleString())+'</small><div>'+escape(m.text)+'</div>'+
  (m.photoId?'<button data-photo-message="'+escape(m.id)+'">Show photo</button>':'')+(m.actor!==me?'<button data-report-message="'+escape(m.id)+'">Report</button>':'')+'</article>').join('')||'<p class="empty">Notes sent with date actions will appear here.</p>')+'</div>';
}
