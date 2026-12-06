'use strict';
const {id}=require('../../../../shared/errors');
const accounts=u=>'accounts/'+id(u), drafts=u=>'profileDrafts/'+id(u), profiles=u=>'profiles/'+id(u);
module.exports={accounts,drafts,profiles};
