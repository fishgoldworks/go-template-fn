'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');

for (const entry of ['index.js', 'src/template.js']) {
  it(entry + ' supports static named ESM helper imports with default identity', function () {
    const url = pathToFileURL(path.join(process.env.TEMPLATE_IMPORT_ROOT || path.join(__dirname, '..'), entry)).href;
    const output = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
            import assert from 'node:assert/strict';
            import template, { render, getPlaceholderNames, getMissingPlaceholderNames } from ${JSON.stringify(url)};
            assert.equal(render, template.render);
            assert.equal(getPlaceholderNames, template.getPlaceholderNames);
            assert.equal(getMissingPlaceholderNames, template.getMissingPlaceholderNames);
            assert.equal(render('Hi \u0024{name}', {name:'Michael'}), 'Hi Michael');
            assert.deepEqual(render('\u0024{x}', {x:7}, {returnAsFragments:true}), [7]);
            assert.deepEqual(getPlaceholderNames('\u0024{x}/\u0024{ y }/\u0024{x}'), ['x','y']);
            assert.deepEqual(getMissingPlaceholderNames('\u0024{x}\u0024{y}', {x:undefined}), ['y']);
            assert.equal(render('\u0024{ x }', {}, {missing:'preserve'}), '\u0024{ x }');
            assert.throws(() => render('\u0024{x}', {}, {missing:'throw'}), e => e.code === 'ERR_TEMPLATE_MISSING_VALUE' && e.placeholderName === 'x');
            process.stdout.write('passed');
        `
      ],
      { encoding: 'utf8', timeout: 10000 }
    );
    assert.equal(output, 'passed');
  });
}
