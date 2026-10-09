'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runNpm } = require('./release-tools');
const metadata = require('../package.json');
// Exercise the maintained aggregate through npm; substitute costly leaf checks only.
for (const failAt of ['lint', 'format:check', undefined]) {
  test(
    'packing-safe verification ' + (failAt ? 'stops on ' + failAt + ' failure' : 'checks types at runtime once'),
    (t) => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'template-quality-workflow-'));
      t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
      const scripts = { ...metadata.scripts };
      for (const name of Object.keys(scripts)) {
        if (name === 'verify:checks' || name === 'test:types') continue;
        scripts[name] = 'node leaf.cjs ' + name;
      }
      // Keep compiler/runtime composition from the real manifest, replacing only compiler execution.
      scripts['test:types'] = scripts['test:types'].replace(/tsc -p [^ &]+/g, 'node leaf.cjs compiler');
      scripts['test:types'] = scripts['test:types'].replace(
        'node scripts/test-types-runtime.js',
        'node leaf.cjs test:types:runtime'
      );
      fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ scripts }));
      fs.writeFileSync(
        path.join(directory, 'leaf.cjs'),
        'const fs=require("node:fs");const step=process.argv[2];fs.appendFileSync("calls.jsonl",JSON.stringify(step)+"\\n");if(step===' +
          JSON.stringify(failAt ?? null) +
          ')process.exit(17);'
      );
      let status = 0;
      let output;
      try {
        output = runNpm(['run', 'verify:checks'], { cwd: directory, timeout: 30000 });
      } catch (error) {
        // Resolver/spawn failures are not the expected leaf-command failure.
        if (!Number.isInteger(error.status)) throw error;
        status = error.status;
        output = error.message;
      }
      assert.ok(fs.existsSync(path.join(directory, 'calls.jsonl')), output);
      const calls = fs.readFileSync(path.join(directory, 'calls.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
      if (failAt) {
        assert.equal(status, 17, output);
        assert.deepEqual(calls, failAt === 'lint' ? ['lint'] : ['lint', 'format:check']);
      } else {
        assert.equal(status, 0, output);
        assert.deepEqual(calls.slice(0, 2), ['lint', 'format:check']);
        assert.equal(calls.filter((step) => step === 'test:types:runtime').length, 1);
        assert.equal(
          calls.some((step) => /pack|verify/.test(step)),
          false,
          'packing-safe checks must not pack recursively'
        );
      }
    }
  );
}
