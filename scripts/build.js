'use strict';
const nativeFs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const webpack = require('webpack');
const { minify_sync: minifyJavaScript } = require('terser');
const checkArtifacts = require('./artifact-contract');
const { assemblePackage } = require('./package-layout');
const { generate } = require('./docs');
const NAME = 'go-template-fn';

async function bundle(root, output) {
  const metadata = JSON.parse(nativeFs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const licence = nativeFs.readFileSync(path.join(root, 'LICENSE.md'), 'utf8').replace(/\r\n/g, '\n').trim();
  const compiler = webpack({
    mode: 'none',
    devtool: 'source-map',
    context: root,
    entry: './index.js',
    target: ['web', 'es2015'],
    plugins: [
      new webpack.BannerPlugin({
        banner: '/*! ' + metadata.name + ' v' + metadata.version + '\n\n' + licence + '\n*/',
        raw: true
      })
    ],
    output: {
      path: output,
      filename: NAME + '.js',
      library: { name: 'goTemplateFn', type: 'umd' },
      globalObject: 'this',
      devtoolNamespace: metadata.name
    }
  });
  let failure;
  let failed = false;
  try {
    await new Promise((resolve, reject) =>
      compiler.run((error, stats) => {
        if (error) reject(error);
        else if (stats.hasErrors()) reject(Error(stats.toString({ all: false, errors: true })));
        else resolve();
      })
    );
  } catch (error) {
    failure = error;
    failed = true;
  }
  try {
    await new Promise((resolve, reject) => compiler.close((error) => (error ? reject(error) : resolve())));
  } catch (error) {
    failure = failed
      ? new AggregateError(
          [failure, error],
          (failure?.message ?? String(failure)) + '; compiler cleanup failed: ' + (error?.message ?? String(error))
        )
      : error;
    failed = true;
  }
  if (failed) throw failure;
}
function minify(output, fs, minifier) {
  const readable = fs.readFileSync(path.join(output, NAME + '.js'), 'utf8');
  const readableMap = fs.readFileSync(path.join(output, NAME + '.js.map'), 'utf8');
  const result = minifier(
    { [NAME + '.js']: readable },
    {
      // HTMLDDA (document.all) must retain strict nullish and typeof semantics.
      compress: { comparisons: false, typeofs: false, pure_getters: false },
      mangle: { properties: false },
      keep_fnames: true,
      output: { comments: /Copyright|SPDX/ },
      sourceMap: { content: readableMap, filename: NAME + '.min.js', url: NAME + '.min.js.map', includeSources: true }
    }
  );
  if (result.error) throw result.error;
  fs.writeFileSync(path.join(output, NAME + '.min.js'), result.code);
  fs.writeFileSync(path.join(output, NAME + '.min.js.map'), result.map);
}
function validateApi(api, expected, filename, mode) {
  if (
    typeof api !== typeof expected ||
    !api ||
    JSON.stringify(Object.keys(api).sort()) !== JSON.stringify(Object.keys(expected).sort())
  )
    throw Error(`${filename} (${mode}) has an incomplete public API.`);
  for (const key of Object.keys(expected)) {
    if (typeof api[key] !== typeof expected[key]) throw Error(`${filename} (${mode}) has an invalid export: ${key}`);
  }
  if (
    api('Hi ${name}')({ name: 'Ada' }) !== 'Hi Ada' ||
    api.render('${x}/${x}', { x: 'X' }) !== 'X/X' ||
    api('${x}/${y}/${x}').placeholderNames.join(',') !== 'x,y' ||
    api('${x}/${y}').findMissingNames({ x: 1 }).join(',') !== 'y'
  )
    throw Error(`${filename} (${mode}) failed the template API contract.`);
}
function validate(root, output, fs) {
  const expected = require(path.join(root, 'index.js'));
  for (const suffix of ['.js', '.min.js']) {
    const filename = NAME + suffix;
    const code = fs.readFileSync(path.join(output, filename), 'utf8');
    const script = new vm.Script(code, { filename });
    for (const mode of ['commonjs', 'global', 'worker-global', 'amd', 'exports-only']) {
      let amd;
      const sandbox = {};
      if (mode === 'commonjs') {
        sandbox.module = { exports: {} };
        sandbox.exports = sandbox.module.exports;
      }
      if (mode === 'exports-only') sandbox.exports = {};
      if (mode === 'worker-global') sandbox.self = sandbox;
      if (mode === 'amd') {
        sandbox.define = (dependencies, factory) => {
          amd = factory();
        };
        sandbox.define.amd = true;
      }
      script.runInNewContext(sandbox, { timeout: 5000 });
      const api =
        mode === 'commonjs'
          ? sandbox.module.exports
          : mode === 'amd'
            ? amd
            : mode === 'exports-only'
              ? sandbox.exports.goTemplateFn
              : sandbox.goTemplateFn;
      validateApi(api, expected, filename, mode);
    }
  }
  checkArtifacts(root, output);
}
async function build({
  root = path.resolve(__dirname, '..'),
  fs = nativeFs,
  minify: minifier = minifyJavaScript
} = {}) {
  const dist = path.join(root, 'package');
  const stage = fs.mkdtempSync(path.join(root, '.build-'));
  const output = path.join(stage, 'output');
  const backup = path.join(stage, 'previous-package');
  let keepRecoveryFiles = false;
  let failure;
  let failed = false;
  try {
    const bundles = path.join(output, 'dist');
    fs.mkdirSync(bundles, { recursive: true });
    await bundle(root, bundles);
    minify(bundles, fs, minifier);
    validate(root, bundles, fs);
    generate({ root });
    assemblePackage(root, output, fs);
    let hadPrevious = false;
    try {
      fs.renameSync(dist, backup);
      hadPrevious = true;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    try {
      fs.renameSync(output, dist);
    } catch (error) {
      if (hadPrevious) {
        try {
          fs.renameSync(backup, dist);
        } catch (rollbackError) {
          keepRecoveryFiles = true;
          // eslint-disable-next-line preserve-caught-error -- AggregateError.errors retains the original and recovery failures.
          throw new AggregateError(
            [error, rollbackError],
            `Build failed; previous package is preserved at ${backup}: ${error?.message ?? String(error)}; rollback failed: ${rollbackError?.message ?? String(rollbackError)}`
          );
        }
      }
      throw error;
    }
  } catch (error) {
    failure = error;
    failed = true;
  }
  if (!keepRecoveryFiles) {
    try {
      fs.rmSync(stage, { recursive: true, force: true });
    } catch (error) {
      const message = `Staging cleanup failed at ${stage}: ${error?.message ?? String(error)}`;
      failure = failed
        ? new AggregateError([failure, error], (failure?.message ?? String(failure)) + '; ' + message)
        : Error(message, { cause: error });
      failed = true;
    }
  }
  if (failed) throw failure;
}
module.exports = { build };
if (require.main === module) {
  if (process.argv.length > 2) throw Error('Usage: node scripts/build.js');
  build()
    .then(() =>
      console.log('Built ' + NAME + ' consumer package, function entries, documentation and validated bundles.')
    )
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
