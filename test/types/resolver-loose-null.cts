import template = require('go-template-fn');
import render = require('go-template-fn/render');

function needsReceiver(this: { prefix: string }, name: string): string {
  return this.prefix + name;
}
function preserveMarker(this: undefined, _name: string, marker: string): string {
  return marker;
}
const resolver: template.MissingResolver = preserveMarker;
resolver('unit', '${unit}');
template('${unit}', { resolveMissing: resolver });
render('${unit}', {}, { resolveMissing: resolver });

const holder = { resolver };
// @ts-expect-error Accessing the resolver through a property would pass the holder as its receiver.
holder.resolver('unit', '${unit}');
// @ts-expect-error Function.call rejects an object even with strictFunctionTypes disabled.
resolver.call(holder, 'unit', '${unit}');
// @ts-expect-error Function.apply enforces the same receiver constraint.
resolver.apply(holder, ['unit', '${unit}']);
// @ts-expect-error Function.bind enforces the same receiver constraint.
resolver.bind(holder);

// @ts-expect-error Disabling strictNullChecks still disallows an explicit object receiver.
template('${unit}', { resolveMissing: needsReceiver });
// @ts-expect-error The focused import enforces the same receiver contract.
render('${unit}', {}, { resolveMissing: needsReceiver });
