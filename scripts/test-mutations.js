'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const independentTestEnv = require('./independent-test-env');

// Each baseline/mutant runs in an independent test coordinator.
const env = independentTestEnv();
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/template.js'), 'utf8');
const mutations = [
  [
    'drop exact preserved marker spacing',
    'parts.push(strTemplate.substring(start, end + endTag.length))',
    'parts.push(startTag + name + endTag)'
  ],
  [
    'accept invalid missing resolvers',
    'resolveMissing !== undefined && typeof resolveMissing !== "string" && typeof resolveMissing !== "function"',
    'false'
  ],
  ['ignore missing resolver callbacks', 'if (parsed.occurrences) {', 'if (false) {'],
  [
    'ignore literal replacements',
    'var replacement = resolveMissing === undefined ? null : resolveMissing;',
    'var replacement = null;'
  ],
  ['ignore retired output flag', 'if ("returnAsFragments" in options) {', 'if (false) {'],
  [
    'resolve repeated missing names out of order',
    'var occurrence = occurrences[i];',
    'var occurrence = occurrences[occurrences.length - 1 - i];'
  ],
  [
    'expose the mutable internal names',
    'namesDescriptor.get = function () { return names.slice(); }',
    'namesDescriptor.get = function () { return names; }'
  ],
  ['reverse discovered name order', 'names.push(entries[i].name)', 'names.unshift(entries[i].name)'],
  ['return all names as missing', '!propertyIsEnumerable.call(values, names[i])', 'true'],
  [
    'missing inspection accepts invalid values',
    'throw new TypeError("template: findMissingNames values must be an object");',
    'return names.slice();'
  ],
  [
    'missing inspection reads values instead of descriptors',
    '!propertyIsEnumerable.call(values, names[i])',
    '!values[names[i]]'
  ],
  [
    'missing inspection admits inherited values',
    '!propertyIsEnumerable.call(values, names[i])',
    '!(names[i] in values)'
  ],
  [
    'strict treats supplied undefined as absent',
    'hasValues && propertyIsEnumerable.call(values, name) ? values[name] : MISSING_VALUE',
    'hasValues && propertyIsEnumerable.call(values, name) && values[name] !== undefined ? values[name] : MISSING_VALUE'
  ],
  ['ignore required placeholders', 'throw missingValueError(name);', 'fragments[position] = null;'],
  ['strict loses stable error code', 'error.code = "ERR_TEMPLATE_MISSING_VALUE"', 'error.code = "WRONG_CODE"'],
  ['strict loses structured placeholder name', 'error.placeholderName = name', 'error.placeholderName = "wrong"'],
  [
    'one-shot ignores provided options',
    'return compileTemplate(strTemplate, options, false)(values)',
    'return compileTemplate(strTemplate, undefined, false)(values)'
  ],
  ['allow replacing the one-shot helper', 'renderDescriptor.writable = false', 'renderDescriptor.writable = true'],
  [
    'inspection ignores supplied delimiters',
    'readOptions(strTemplate, options)',
    'readOptions(strTemplate, undefined)'
  ],
  ['overwrite duplicate positions', 'positions.push(parts.length);', 'positions[0] = parts.length;'],
  ['restart tail at zero', 'parts.push(strTemplate.substring(offset));', 'parts.push(strTemplate.substring(0));'],
  ['restore prototype-bearing dictionary', 'Object.create(null)', '{}'],
  ['admit inherited/hidden values', 'propertyIsEnumerable.call(values, entry.name)', 'entry.name in values'],
  ['accept invalid output modes', 'outputMode !== "string" && outputMode !== "fragments"', 'false'],
  ['accept empty closing delimiter', 'typeof endTag !== "string" || endTag.length === 0', 'typeof endTag !== "string"'],
  [
    'accept empty opening delimiter',
    'typeof startTag !== "string" || startTag.length === 0',
    'typeof startTag !== "string"'
  ],
  [
    'reread repeated getters',
    'fragments[entry.positions[j]] = value;',
    'fragments[entry.positions[j]] = values[entry.name];'
  ],
  ['share mutable render state', 'var fragments = parts.slice();', 'var fragments = parts;'],
  ['share constant fragment arrays', 'return parts.slice();', 'return parts;'],
  ['stop trimming names', '.trim()', ''],
  [
    'coerce raw fragment values',
    'fragments[entry.positions[j]] = value;',
    'fragments[entry.positions[j]] = String(value);'
  ],
  [
    'enumerate all input keys',
    'if (values != null && typeof values === "object") {',
    'if (values != null && typeof values === "object") { Object.keys(values);'
  ],
  ['single string uses default hint', 'prefix.concat(value, suffix)', 'prefix + value + suffix'],
  ['single string accepts symbols', 'prefix.concat(value, suffix)', 'prefix + String(value) + suffix'],
  ['single string admits inherited values', 'propertyIsEnumerable.call(values, name)', 'name in values'],
  ['convert double values before resolving later getters', 'a = values[name0];', 'a = String(values[name0]);'],
  [
    'reuse repeated object conversion',
    'type === "string" || type === "number" || type === "boolean" || type === "bigint" || type === "symbol"',
    'true'
  ],
  ['reuse repeated function conversion', 'type === "symbol")', 'type === "symbol" || type === "function")'],
  [
    'default comma for repeated missing values',
    'if (empty === undefined) empty = literals.join("");',
    'if (empty === undefined) empty = literals.join();'
  ],
  ['convert repeated objects with default hint', 'fragments[i * 2 - 1] = value;', 'fragments[i * 2 - 1] = "" + value;'],
  ['reread single-name object getters', 'fragments[i * 2 - 1] = value;', 'fragments[i * 2 - 1] = values[name];'],
  ['lose literal segments around empty markers', 'text += parts[i];', 'text = parts[i];'],
  ['route raw fragments into string fast paths', 'if (!returnAsFragments) {', 'if (true) {']
];
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'go-template-fn-mutations-'));
let killed = 0;
try {
  const baseline = path.join(temp, 'baseline.cjs');
  fs.writeFileSync(
    baseline,
    'require(' +
      JSON.stringify(path.join(root, 'test/helpers/contract.js')) +
      ')(' +
      JSON.stringify('baseline') +
      ', require(' +
      JSON.stringify(path.join(root, 'src/template.js')) +
      '));\n'
  );
  const baselineResult = spawnSync(process.execPath, ['--test', '--test-reporter=tap', baseline], {
    encoding: 'utf8',
    env,
    timeout: 10000,
    maxBuffer: 4 * 1024 * 1024
  });
  if (baselineResult.error || baselineResult.status !== 0) {
    throw baselineResult.error || new Error('Unmodified baseline failed: ' + baselineResult.stdout);
  }
  for (let i = 0; i < mutations.length; i++) {
    const [name, before, after] = mutations[i];
    // These established controls intentionally mutate the first matching expression.
    const changed = require('./mutation-target')(source, before, after, name, false);
    // A syntax failure is not evidence that a behavioral regression was detected.
    new vm.Script(changed);
    const file = path.join(temp, 'mutation-' + i + '.cjs');
    const driver = path.join(temp, 'driver-' + i + '.cjs');
    fs.writeFileSync(file, changed);
    fs.writeFileSync(
      driver,
      'require(' +
        JSON.stringify(path.join(root, 'test/helpers/contract.js')) +
        ')(' +
        JSON.stringify(name) +
        ', require(' +
        JSON.stringify(file) +
        '));\n'
    );
    const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', driver], {
      encoding: 'utf8',
      env,
      timeout: 10000,
      maxBuffer: 4 * 1024 * 1024
    });
    if (result.error || result.signal) throw result.error || new Error('Mutation process interrupted: ' + name);
    if (
      result.status !== 0 &&
      /^# fail [1-9]\d*$/m.test(result.stdout) &&
      /failureType: 'testCodeFailure'/.test(result.stdout)
    ) {
      killed++;
      console.log('CAUGHT: ' + name);
    } else {
      console.error('NOT CAUGHT: ' + name);
      console.error(result.stdout.slice(-3000), result.stderr);
    }
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log('Detected ' + killed + ' / ' + mutations.length + ' targeted mutations.');
if (killed !== mutations.length) process.exitCode = 1;
