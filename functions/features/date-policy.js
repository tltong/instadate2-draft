'use strict';
const {need,optional,str,id}=require('../shared/errors');
const datePath=d=>'dates/'+id(d), hostDates=u=>'hostDates/'+id(u)+'/items', related=u=>'dateRelations/'+id(u)+'/items';
const pair=(d,u)=>datePath(d)+'/participants/'+id(u), pairs=d=>datePath(d)+'/participants';
const slot=(u,d)=>'schedules/'+id(u)+'/confirmed/'+id(d);
const cutoff=d=>d.startsAt-3600000;
const TYPES=['Drinks','Meal','Active','Movie / Show','Cultural','Getaway','Extra special','Other'];
const PAYS=['Host pays','Guest pays','Split'];
const OPEN=['Men','Women','Both'];
const PRESTIGE=['$','$$','$$$'];
const terminal=s=>['cancelled','expired','completed'].includes(s);
const isOpen=d=>['active','applied'].includes(d.state);
const cityKey=(country,city)=>country+'|'+city.trim().toLocaleLowerCase('en');
const canJoin=(g,o)=>o==='Both'||o==='Men'&&g==='Man'||o==='Women'&&g==='Woman';
function slotConflict(a,b){return Math.abs(a-b)<7200000;}
function zoneTimeParts(ms,zone){try{return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms).reduce((a,p)=>(a[p.type]=p.value,a),{});}catch{return null;}}
function normalize(x,now){
 const out={startsAt:x.startsAt, timeZone:str(x.timeZone,80), localTime:str(x.localTime,16),
   placeId:str(x.placeId,300),city:str(x.city,100),area:str(x.area,100),
   country:str(x.country,2).toUpperCase(),dateType:x.dateType,whoPays:x.whoPays,openTo:x.openTo,prestige:x.prestige,
   comment:optional(x.comment,1000),customDateType:optional(x.customDateType,60)};
 need(Number.isSafeInteger(out.startsAt)&&out.startsAt>now+3600000&&out.startsAt<=now+366*86400000,'invalid-argument','Choose a future date more than an hour away, within a year.');
 const p=zoneTimeParts(out.startsAt,out.timeZone);
 need(p&&out.localTime===p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute,'invalid-argument','The selected time does not match the venue time zone.');
 need(TYPES.includes(out.dateType)&&PAYS.includes(out.whoPays)&&OPEN.includes(out.openTo)&&PRESTIGE.includes(out.prestige),'invalid-argument','Select all required date options.');
 need(out.dateType!=='Other'||out.customDateType,'invalid-argument','Enter your custom date type.');
 if(out.dateType!=='Other')out.customDateType='';
 return {...out,cityKey:cityKey(out.country,out.city)};
}
function visible(d,dateId,host,status=null){return {dateId,startsAt:d.startsAt,timeZone:d.timeZone,country:d.country,city:d.city,area:d.area,dateType:d.dateType,customDateType:d.customDateType,whoPays:d.whoPays,openTo:d.openTo,prestige:d.prestige,comment:d.comment,host,status};}
module.exports={datePath,hostDates,related,pair,pairs,slot,cutoff,TYPES,PAYS,OPEN,PRESTIGE,terminal,isOpen,cityKey,canJoin,slotConflict,normalize,visible};
