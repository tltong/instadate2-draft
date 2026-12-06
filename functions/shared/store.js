'use strict';
function firestoreStore(db,FieldPath) {
  const ref=(path)=>db.doc(path);
  const query=(path,opts={})=>{
    let q=db.collection(path);
    for(const [f,op,v] of opts.where??[])q=q.where(f,op,v);
    for(const [f,d] of opts.order??[])q=q.orderBy(f==='__name__'?FieldPath.documentId():f,d);
    if(opts.after)q=q.startAfter(...opts.after);
    if(opts.limit)q=q.limit(opts.limit);
    return q;
  };
  const row=s=>s.exists?s.data():null;
  const rows=s=>s.docs.map(d=>({id:d.id,data:d.data()}));
  return {
    get:async path=>row(await ref(path).get()),
    list:async(p,o)=>rows(await query(p,o).get()),
    atomic:fn=>db.runTransaction(async t=>{
      const writes=new Map();
      const api={
        get:async p=>writes.has(p)?(writes.get(p)??null):row(await t.get(ref(p))),
        list:async(p,o)=>rows(await t.get(query(p,o))),
        set:(p,d)=>writes.set(p,d),del:p=>writes.set(p,null)
      };
      const result=await fn(api);
      for(const [p,d] of writes)d===null?t.delete(ref(p)):t.set(ref(p),d);
      return result;
    })
  };
}
module.exports={firestoreStore};
