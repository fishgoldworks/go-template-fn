'use strict';
// Reuse the installed-consumer compiler setup and emitted fixtures. The default
// target is generated package/, never the private development root.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
execFileSync(process.execPath, [path.join(__dirname, 'test-types.js'), '--runtime-only', ...process.argv.slice(2)], {
  stdio: 'inherit'
});
