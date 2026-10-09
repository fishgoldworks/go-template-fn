'use strict';
// Run from the source checkout: node examples/api.js
function examples(template) {
  const messageText = 'Hi ${recipientName}, your offer for ${listingTitle} was accepted. View: ${listingUrl}';
  const supportedFields = new Set(['recipientName', 'listingTitle', 'listingUrl']);
  const unsupported = template
    .getPlaceholderNames('Your offer for ${listingTtile} was accepted.')
    .filter((name) => !supportedFields.has(name));
  const sampleValues = { recipientName: 'Michael', listingTitle: 'Garden tidy-up' };
  const missing = template.getMissingPlaceholderNames(messageText, sampleValues);
  const preview = template(messageText, { missing: 'preserve' })(sampleValues);
  const renderNotification = template(messageText, { missing: 'throw' });
  let errorCode, missingPlaceholderName;
  try {
    renderNotification(sampleValues);
  } catch (error) {
    if (error.code !== 'ERR_TEMPLATE_MISSING_VALUE') throw error;
    errorCode = error.code;
    missingPlaceholderName = error.placeholderName;
  }
  const complete = renderNotification({ ...sampleValues, listingUrl: '/listings/4821' });
  const copyText = template.render('${listingTitle} | ${priceLabel} | ${listingUrl}', {
    listingTitle: 'Solid oak desk',
    priceLabel: '$180',
    listingUrl: '/listings/4821'
  });
  return { unsupported, missing, preview, errorCode, missingPlaceholderName, complete, copyText };
}
module.exports = examples;
if (require.main === module) console.log(JSON.stringify(examples(require('..')), null, 2));
