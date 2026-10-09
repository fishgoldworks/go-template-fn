'use strict';
const contract = require('./helpers/contract');
const entries = require('./helpers/entries')();
for (const [name, template] of entries.slice(1)) contract(name, template);
