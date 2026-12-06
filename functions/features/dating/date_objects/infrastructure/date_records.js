'use strict';
const {id}=require('../../../../shared/errors');
const datePath=d=>'dates/'+id(d), hostDates=u=>'hostDates/'+id(u)+'/items', related=u=>'dateRelations/'+id(u)+'/items';
const pair=(d,u)=>datePath(d)+'/participants/'+id(u), pairs=d=>datePath(d)+'/participants';
const slot=(u,d)=>'schedules/'+id(u)+'/confirmed/'+id(d);
module.exports={datePath,hostDates,related,pair,pairs,slot};
