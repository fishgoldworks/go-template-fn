import './native-capabilities-setup.cjs';
import template, { render } from 'go-template-fn';
import renderSubpath, { render as namedRender } from 'go-template-fn/render';
try {
  if (renderSubpath !== render || namedRender !== render || render !== template.render)
    throw Error('Render import identity changed');
  global.templateCapabilityContract.verify(template, global.templateCapabilityFixture);
} finally {
  global.templateCapabilityFixture.restore();
}
console.log('CAPABILITIES_OK ' + process.env.TEMPLATE_CAPABILITY_SCENARIO + ' ' + process.version);
