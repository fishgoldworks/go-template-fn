'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/template'), 'utf8');
for (const options of ['{startTag:"",endTag:""}', '{startTag:1,endTag:2}']) {
  it('rejects formerly nonterminating delimiters ' + options, function () {
    assert.throws(
      () =>
        vm.runInNewContext(
          source + '\nmodule.exports("1x2", ' + options + ');',
          { module: { exports: {} } },
          { timeout: 1000 }
        ),
      (error) => error.name === 'TypeError'
    );
  });
}
