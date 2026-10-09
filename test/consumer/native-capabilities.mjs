import './native-capabilities-setup.cjs';
import template, { render, getPlaceholderNames, getMissingPlaceholderNames } from 'go-template-fn';
try {
  if (
    render !== template.render ||
    getPlaceholderNames !== template.getPlaceholderNames ||
    getMissingPlaceholderNames !== template.getMissingPlaceholderNames
  )
    throw Error('Named helper identity changed');
  global.templateCapabilityContract.verify(template, global.templateCapabilityFixture);
} finally {
  global.templateCapabilityFixture.restore();
}
console.log('CAPABILITIES_OK ' + process.env.TEMPLATE_CAPABILITY_SCENARIO + ' ' + process.version);
