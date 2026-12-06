'use strict';
module.exports={
 ...require('./infrastructure/block_repository'),
 feature:(...args)=>require('./application/moderation').feature(...args)
};
