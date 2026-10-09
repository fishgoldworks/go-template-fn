'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'template-types-runtime-'));
try {
  fs.mkdirSync(path.join(temp, 'node_modules'));
  fs.symlinkSync(root, path.join(temp, 'node_modules/go-template-fn'), 'junction');
  fs.copyFileSync(path.join(root, 'test/types/named-imports.mts'), path.join(temp, 'consumer.mts'));
  fs.writeFileSync(
    path.join(temp, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: 'ES2020',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        types: [],
        outDir: 'out',
        skipLibCheck: false,
        exactOptionalPropertyTypes: true
      },
      files: ['consumer.mts']
    })
  );
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', path.join(temp, 'tsconfig.json')], {
    cwd: temp,
    stdio: 'inherit',
    timeout: 30000
  });
  execFileSync(process.execPath, [path.join(temp, 'out/consumer.mjs')], {
    cwd: temp,
    stdio: 'inherit',
    timeout: 10000
  });
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
