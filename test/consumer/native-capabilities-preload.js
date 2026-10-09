// Evaluates before the package dependency, after native ESM linking has completed.
'use strict';
var capabilities = require('../helpers/native-capabilities');
var path = require('path');
var root = process.env.TEMPLATE_CAPABILITIES_ROOT;
var rootModule = require.cache[require.resolve(root)];
var sourceModule = require.cache[require.resolve(path.join(root, 'src/template.js'))];
// Native ESM linking can create unevaluated CommonJS cache entries.
if ((rootModule && rootModule.loaded) || (sourceModule && sourceModule.loaded)) {
  throw Error('Capability setup ran after library evaluation');
}
global.templateCapabilityContract = capabilities;
global.templateCapabilityFixture = capabilities.prepare(global, process.env.TEMPLATE_CAPABILITY_SCENARIO);
