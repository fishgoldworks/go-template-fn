'use strict';
const { it } = require('node:test');
const assert = require('node:assert/strict');
const examples = require('../examples/api');
for (const [name, template] of require('./helpers/entries')()) {
  it(name + ' runs the editor, preview, notification and copy-format examples', () => {
    const actual = examples(template);
    assert.deepEqual(Array.from(actual.unsupported), ['listingTtile']);
    assert.deepEqual(Array.from(actual.missing), ['listingUrl']);
    assert.equal(actual.preview, 'Hi Michael, your offer for Garden tidy-up was accepted. View: ${listingUrl}');
    assert.equal(actual.errorCode, 'ERR_TEMPLATE_MISSING_VALUE');
    assert.equal(actual.missingPlaceholderName, 'listingUrl');
    assert.equal(actual.complete, 'Hi Michael, your offer for Garden tidy-up was accepted. View: /listings/4821');
    assert.equal(actual.copyText, 'Solid oak desk | $180 | /listings/4821');
  });
}
