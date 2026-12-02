'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const packageRoot = path.join(root, 'package');
const consumerFiles = [
  'index.js',
  'index.d.ts',
  'src/template.js',
  'README.md',
  'docs/API.md',
  'LICENSE.md',
  'CHANGELOG.md'
];
const bundleFiles = [
  'dist/go-template-fn.js',
  'dist/go-template-fn.js.map',
  'dist/go-template-fn.min.js',
  'dist/go-template-fn.min.js.map'
];
function getFunctionNames(directory = root) {
  const api = require(path.join(directory, 'index.js'));
  return Object.keys(api).filter((name) => typeof api[name] === 'function');
}
function functionEntries(directory = root) {
  const names = getFunctionNames(directory);
  const entries = {
    'index.mjs':
      "import compiler from './src/template.js';\nexport default compiler;\n" +
      names.map((name) => 'export const ' + name + ' = compiler.' + name + ';\n').join(''),
    'index.d.mts': [
      "import compiler = require('./index.js');",
      'export default compiler;',
      'export { ' + names.join(', ') + " } from './index.js';",
      'export type {',
      '  DelimiterOptions,',
      '  OutputMode,',
      '  MissingResolver,',
      '  Options,',
      '  StringOptions,',
      '  FragmentOptions,',
      '  MissingValueError,',
      '  ValueArguments,',
      '  StringRenderer,',
      '  FragmentRenderer,',
      '  Renderer,',
      '  CompiledRenderer,',
      '  OneShotArguments',
      "} from './index.js';",
      ''
    ].join('\n')
  };
  for (const name of names) {
    entries[name + '.js'] = "'use strict';\nmodule.exports = require('./src/template')." + name + ';\n';
    entries[name + '.mjs'] =
      'import ' + name + " from './" + name + ".js';\nexport { " + name + ' };\nexport default ' + name + ';\n';
    const common =
      "import compiler = require('./index');\ntype FunctionType = typeof compiler." +
      name +
      ';\ndeclare const ' +
      name +
      ': FunctionType & { readonly ' +
      name +
      ': FunctionType };\nexport = ' +
      name +
      ';\n';
    entries[name + '.d.ts'] = common;
    entries[name + '.d.cts'] = common;
    entries[name + '.d.mts'] =
      'import { ' + name + " } from './index.js';\nexport { " + name + ' };\nexport default ' + name + ';\n';
  }
  return entries;
}
function consumerManifest(directory = root) {
  const metadata = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
  const manifest = {};
  for (const field of [
    'name',
    'version',
    'description',
    'license',
    'author',
    'email',
    'keywords',
    'homepage',
    'repository',
    'bugs',
    'funding',
    'os',
    'cpu',
    'dependencies',
    'peerDependencies',
    'peerDependenciesMeta',
    'optionalDependencies',
    'publishConfig'
  ]) {
    if (metadata[field] !== undefined) manifest[field] = metadata[field];
  }
  // The source API owns the inventory; metadata-only documentation fixtures use
  // the same library inventory without needing a second copy of its runtime.
  const names = getFunctionNames(fs.existsSync(path.join(directory, 'index.js')) ? directory : root);
  const exports = {
    '.': [
      {
        types: { import: './index.d.mts', default: './index.d.ts' },
        import: './index.mjs',
        default: './index.js'
      },
      './index.js'
    ]
  };
  for (const name of names)
    exports['./' + name] = [
      {
        types: { import: './' + name + '.d.mts', require: './' + name + '.d.cts', default: './' + name + '.d.ts' },
        import: './' + name + '.mjs',
        default: './' + name + '.js'
      },
      './' + name + '.js'
    ];
  for (const file of [...consumerFiles, ...bundleFiles, 'package.json']) exports['./' + file] = './' + file;
  exports['./index'] = './index.js';
  exports['./src/template'] = './src/template.js';
  exports['./dist/go-template-fn'] = './dist/go-template-fn.js';
  exports['./dist/go-template-fn.min'] = './dist/go-template-fn.min.js';
  return Object.assign(manifest, {
    engines: { node: '>=8.0.0' },
    main: 'index.js',
    types: 'index.d.ts',
    exports,
    unpkg: './dist/go-template-fn.min.js',
    jsdelivr: './dist/go-template-fn.min.js',
    files: [
      ...consumerFiles,
      'index.mjs',
      'index.d.mts',
      ...names.flatMap((name) => ['.js', '.mjs', '.d.ts', '.d.cts', '.d.mts'].map((extension) => name + extension)),
      ...bundleFiles
    ],
    sideEffects: ['./dist/go-template-fn.js', './dist/go-template-fn.min.js']
  });
}
function assemblePackage(directory, output, io = fs) {
  for (const file of consumerFiles) {
    io.mkdirSync(path.dirname(path.join(output, file)), { recursive: true });
    io.copyFileSync(path.join(directory, file), path.join(output, file));
  }
  for (const [file, text] of Object.entries(functionEntries(directory)))
    io.writeFileSync(path.join(output, file), text);
  io.writeFileSync(path.join(output, 'package.json'), JSON.stringify(consumerManifest(directory), null, 2) + '\n');
}
module.exports = {
  root,
  packageRoot,
  consumerFiles,
  bundleFiles,
  getFunctionNames,
  functionEntries,
  consumerManifest,
  assemblePackage
};
