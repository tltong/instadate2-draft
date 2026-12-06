'use strict';
const {id}=require('../../../shared/errors');
const block=(u,v)=>'blocks/'+id(u)+'/users/'+id(v);
async function blocked(t,u,v){
 return !!(await t.get(block(u,v))||await t.get(block(v,u)));
}
module.exports={block,blocked};
