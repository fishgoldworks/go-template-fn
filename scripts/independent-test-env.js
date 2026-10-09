'use strict';

// Fresh test coordinators must not inherit Node's private parent-runner marker.
// Windows resolves environment names case-insensitively, unlike a cloned object.
module.exports = function independentTestEnv(environment = process.env) {
  const env = { ...environment };
  for (const name of Object.keys(env)) {
    if (name === 'NODE_TEST_CONTEXT' || (process.platform === 'win32' && name.toUpperCase() === 'NODE_TEST_CONTEXT')) {
      delete env[name];
    }
  }
  return env;
};
