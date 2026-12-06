'use strict';
module.exports={
 ...require('./domain/date_policy'),
 ...require('./infrastructure/date_records'),
 feature:(...args)=>require('./application/manage_dates').feature(...args)
};
