'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');

for (const entry of ['index.js', 'src/template.js']) {
  it(entry + ' supports static named ESM imports with default identity', function () {
    const url = pathToFileURL(path.join(process.env.TEMPLATE_IMPORT_ROOT || path.join(__dirname, '..'), entry)).href;
    const output = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
            import assert from 'node:assert/strict';
            import template, { template as namedCompiler, render } from ${JSON.stringify(url)};
            assert.equal(namedCompiler, template);
            assert.equal(render, template.render);
            assert.equal(render('Hi \u0024{role}', {role:'maintainer'}), 'Hi maintainer');
            assert.deepEqual(render('\u0024{x}', {x:7}, {outputMode:'fragments'}), [7]);
            assert.deepEqual(template('\u0024{x}/\u0024{ y }/\u0024{x}').placeholderNames, ['x','y']);
            assert.deepEqual(template('\u0024{x}\u0024{y}').findMissingNames({x:undefined}), ['y']);
            assert.equal(render('\u0024{ x }', {}, {resolveMissing: (_name, placeholder) => placeholder}), '\u0024{ x }');
            assert.throws(() => render('\u0024{x}', {}, {requiredNames: 'all'}), e => e.code === 'ERR_TEMPLATE_MISSING_VALUE' && e.placeholderName === 'x');
            process.stdout.write('passed');
        `
      ],
      { encoding: 'utf8', timeout: 10000 }
    );
    assert.equal(output, 'passed');
  });
}
