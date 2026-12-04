'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const metadata = require('../package.json');
const name = metadata.name;
let compiler = require.resolve('typescript/lib/tsc.js');
let directory = path.join(root, 'package');
let runtimeOnly = false;
const args = process.argv.slice(2);
while (args.length) {
  const flag = args.shift();
  if (flag === '--runtime-only') {
    runtimeOnly = true;
    continue;
  }
  if (!['--compiler', '--package'].includes(flag) || !args.length)
    throw Error(
      'Usage: npm run test:types -- [--compiler path/to/tsc.js] [--package installed-package] [--runtime-only]'
    );
  const value = path.resolve(args.shift());
  if (flag === '--compiler') compiler = value;
  else directory = value;
}
const ts = require(path.join(path.dirname(compiler), 'typescript.js'));
const [major, minor] = ts.version.split('.').map(Number);
const atLeast = (a, b) => major > a || (major === a && minor >= b);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), name + '-types-'));
const packageRoot = path.join(temporary, 'node_modules', name);
const fixtureRoot = path.join(temporary, 'test/types');
function run(arguments_, options = {}) {
  const { executable = process.execPath, ...commandOptions } = options;
  return execFileSync(executable, arguments_, { cwd: temporary, stdio: 'inherit', ...commandOptions });
}
function fixtureName(file) {
  return atLeast(4, 7) ? file : file.replace(/\.cts$/, '.cjs.ts').replace(/\.mts$/, '.esm.ts');
}
function readConfiguration(file) {
  const own = JSON.parse(fs.readFileSync(file, 'utf8'));
  const parent = own.extends ? readConfiguration(path.resolve(path.dirname(file), own.extends)) : {};
  return { ...parent, ...own, compilerOptions: { ...parent.compilerOptions, ...own.compilerOptions } };
}
function compile(label, config, overrides = {}) {
  const options = { ...config.compilerOptions, ...overrides, skipLibCheck: false, types: [] };
  // These legacy modes intentionally cover older consumers while TS 6 still supports them.
  if (atLeast(6, 0)) options.ignoreDeprecations = '6.0';
  if (!atLeast(4, 7)) {
    if (['Node16', 'NodeNext'].includes(options.module)) options.module = 'CommonJS';
    if (['Node16', 'NodeNext'].includes(options.moduleResolution)) options.moduleResolution = 'node';
    delete options.moduleDetection;
  }
  if (!atLeast(4, 4)) delete options.exactOptionalPropertyTypes;
  if (!atLeast(5, 0)) delete options.verbatimModuleSyntax;
  // Verbatim module syntax already implies isolated modules. TypeScript 5.0 rejects both flags together.
  if (options.verbatimModuleSyntax) delete options.isolatedModules;
  if (!atLeast(4, 1)) delete options.noUncheckedIndexedAccess;
  if (!atLeast(3, 8)) {
    options.target = 'ES2017';
    options.lib = ['ES2017', 'DOM'];
  }
  const files = config.files.filter((file) => !file.includes('inferred-guards') || atLeast(5, 5)).map(fixtureName);
  const json = { compilerOptions: options, files };
  const configFile = path.join(fixtureRoot, 'check.json');
  fs.writeFileSync(configFile, JSON.stringify(json));
  run([compiler, '-p', configFile]);
  console.log('PASS ' + label);
}
try {
  // A real package copy prevents checkout aliases or JavaScript inference from
  // making a missing distributed declaration look valid.
  fs.cpSync(directory, packageRoot, {
    recursive: true,
    filter: (file) =>
      !['node_modules', '.git', 'test', 'scripts', 'reviews', 'artifacts', 'temp', '.tmp'].includes(path.basename(file))
  });
  fs.mkdirSync(fixtureRoot, { recursive: true });
  fs.writeFileSync(path.join(temporary, 'package.json'), '{"private":true}');
  for (const file of fs.readdirSync(path.join(root, 'test/types'))) {
    if (!/\.(?:ts|cts|mts)$/.test(file)) continue;
    let source = fs
      .readFileSync(path.join(root, 'test/types', file), 'utf8')
      .replace(/(['"])\.\.\/\.\.\/index\.d\.ts\1/g, '$1../../node_modules/' + name + '/index.d.ts$1')
      .replace(/(['"])\.\.\/\.\.\/index\.mjs\1/g, '$1../../node_modules/' + name + '/index.mjs$1')
      .replace(/(['"])\.\.\/\.\.(?:\/index(?:\.js)?)?\1/g, '$1' + name + '$1')
      .replace(/(['"])\.\.\/\.\.\/src\//g, '$1' + name + '/src/');
    if (!atLeast(4, 5))
      source = source.replace(/import[\s\S]*?from\s+['"][^'"]+['"];?/g, (statement) =>
        statement.replace(/\btype /g, '')
      );
    fs.writeFileSync(path.join(fixtureRoot, fixtureName(file)), source);
  }
  console.log('TypeScript ' + ts.version + '; package ' + directory);
  if (!runtimeOnly) {
    const configurations = ['tsconfig.json', 'tsconfig.global.json', 'tsconfig.exact-optional.json'];
    for (const file of configurations) {
      if (file.includes('bundler') && !atLeast(5, 0)) continue;
      if (file.includes('exact-optional') && !atLeast(4, 4)) continue;
      compile(file, readConfiguration(path.join(root, 'test/types', file)));
    }
  }
  const runtime = process.env.TEMPLATE_RUNTIME_NODE || process.execPath;
  const esmRuntime = process.env.TEMPLATE_ESM_NODE || process.execPath;
  const emitted = path.join(temporary, 'emitted');
  const namedConfig = {
    compilerOptions: {
      strict: true,
      exactOptionalPropertyTypes: true,
      target: 'ES2020',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      esModuleInterop: true,
      noEmitOnError: true,
      outDir: emitted
    },
    files: ['named-imports.mts']
  };
  compile('emitted named imports', namedConfig);
  run([path.join(emitted, atLeast(4, 7) ? 'named-imports.mjs' : 'named-imports.esm.js')], {
    executable: atLeast(4, 7) ? esmRuntime : runtime
  });
  const subpathOptions = {
    strict: true,
    target: 'ES5',
    lib: ['ES5'],
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    isolatedModules: true,
    verbatimModuleSyntax: true,
    noEmitOnError: true,
    outDir: emitted
  };
  if (!runtimeOnly) {
    const looseNullChecks = {
      compilerOptions: { ...subpathOptions, strictNullChecks: false, exactOptionalPropertyTypes: false, noEmit: true },
      files: ['resolver-loose-null.cts']
    };
    compile('CommonJS resolvers with strictNullChecks disabled', looseNullChecks);
    compile('CommonJS resolvers with strictNullChecks and strictFunctionTypes disabled', looseNullChecks, {
      strictFunctionTypes: false
    });
  }
  for (const esModuleInterop of [false, true]) {
    compile('CommonJS subpaths; esModuleInterop=' + esModuleInterop, {
      compilerOptions: { ...subpathOptions, esModuleInterop },
      files: ['subpath-commonjs.cts']
    });
    run([path.join(emitted, atLeast(4, 7) ? 'subpath-commonjs.cjs' : 'subpath-commonjs.cjs.js')], {
      executable: runtime
    });
  }
  const esmConfig = {
    compilerOptions: { ...subpathOptions, esModuleInterop: true },
    files: ['subpath-esm.mts']
  };
  compile('ES module default and named subpaths', esmConfig);
  run([path.join(emitted, atLeast(4, 7) ? 'subpath-esm.mjs' : 'subpath-esm.esm.js')], {
    executable: atLeast(4, 7) ? esmRuntime : runtime
  });
  if (!runtimeOnly && atLeast(4, 7)) {
    compile(
      'Node16 CommonJS and ES module root and subpaths',
      { ...esmConfig, files: ['subpath-commonjs.cts', 'subpath-esm.mts'] },
      { module: 'Node16', moduleResolution: 'Node16', noEmit: true }
    );
  }
  if (!runtimeOnly && atLeast(5, 0)) {
    compile('Bundler root and subpaths; ES5 without DOM or synthetic defaults', esmConfig, {
      module: 'ESNext',
      moduleResolution: 'Bundler',
      esModuleInterop: false,
      allowSyntheticDefaultImports: false,
      noEmit: true
    });
  }
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
