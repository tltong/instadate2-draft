'use strict';
const {id}=require('../../../../shared/errors');
const wallet=u=>'wallets/'+id(u), entries=u=>wallet(u)+'/entries', packDoc='paymentConfig/packs';
module.exports={wallet,entries,packDoc};
