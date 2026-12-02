'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { SourceMap } = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { build } = require('./build.js');
const project = path.resolve(__dirname, '..');
const name = require('../package.json').name;
async function fixture(action) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), name + '-build-'));
  try {
    for (const file of [
      'index.js',
      'index.d.ts',
      'src',
      'package.json',
      'LICENSE.md',
      'CHANGELOG.md',
      'scripts/README.template.md',
      'scripts/API.template.md'
    ])
      fs.cpSync(path.join(project, file), path.join(root, file), { recursive: true });
    fs.mkdirSync(path.join(root, 'package'));
    fs.writeFileSync(path.join(root, 'package/previous.txt'), 'previous valid release');
    await action(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
function previous(root) {
  assert.equal(fs.readFileSync(path.join(root, 'package/previous.txt'), 'utf8'), 'previous valid release');
}
test('both executable browser bundles map the required-value error to its original source', () =>
  fixture(async (root) => {
    await build({ root });
    assert.deepEqual(
      fs.readdirSync(path.join(root, 'package/dist')).sort(),
      [name + '.js', name + '.js.map', name + '.min.js', name + '.min.js.map'].sort()
    );
    const source = require(path.join(root, 'index.js'));
    const helper = 'function missingValueError(';
    const originalLines = fs.readFileSync(path.join(root, 'src/template.js'), 'utf8').split('\n');
    const originalLine = originalLines.findIndex((line) => line.startsWith(helper));
    assert.notEqual(originalLine, -1);
    for (const suffix of ['.js', '.min.js']) {
      const bundle = path.join(root, 'package/dist', name + suffix);
      const api = require(bundle);
      assert.equal(typeof api, typeof source);
      assert.deepEqual(Object.keys(api), Object.keys(source));
      const lines = fs.readFileSync(bundle, 'utf8').split('\n');
      const line = lines.findIndex((text) => text.includes(helper));
      assert.notEqual(line, -1);
      const column = lines[line].indexOf(helper) + 'function '.length;
      const map = new SourceMap(JSON.parse(fs.readFileSync(bundle + '.map', 'utf8')));
      const position = map.findEntry(line, column);
      assert.match(position.originalSource, /\/src\/template\.js$/);
      assert.equal(position.originalLine, originalLine);
    }
  }));
test('bundle failure preserves the previous release and stops minification', () =>
  fixture(async (root) => {
    fs.writeFileSync(path.join(root, 'index.js'), 'invalid syntax !!!!');
    let minified = false;
    await assert.rejects(
      build({
        root,
        minify() {
          minified = true;
        }
      })
    );
    assert.equal(minified, false);
    previous(root);
  }));
test('minifier failure preserves the previous release', () =>
  fixture(async (root) => {
    await assert.rejects(
      build({
        root,
        minify() {
          throw Error('minifier fault');
        }
      }),
      /minifier fault/
    );
    previous(root);
  }));

test('documentation generation failure preserves the previous complete package', () =>
  fixture(async (root) => {
    fs.appendFileSync(path.join(root, 'scripts/README.template.md'), '\n{{UNKNOWN_DOCUMENTATION_TOKEN}}\n');
    await assert.rejects(build({ root }), /UNKNOWN_DOCUMENTATION_TOKEN/);
    previous(root);
    assert.deepEqual(
      fs.readdirSync(root).filter((file) => file.startsWith('.build-')),
      []
    );
  }));

test('function entry generation failure preserves the previous complete package', () =>
  fixture(async (root) => {
    const fault = Error('function entry write failed');
    await assert.rejects(
      build({
        root,
        fs: {
          ...fs,
          writeFileSync(file, ...args) {
            if (path.basename(file) === 'render.mjs') throw fault;
            return fs.writeFileSync(file, ...args);
          }
        }
      }),
      (error) => error === fault
    );
    previous(root);
    assert.deepEqual(
      fs.readdirSync(root).filter((file) => file.startsWith('.build-')),
      []
    );
  }));
test('invalid minified output is rejected before replacement', () =>
  fixture(async (root) => {
    await assert.rejects(
      build({
        root,
        minify() {
          return { code: '!@broken', map: '{}' };
        }
      })
    );
    previous(root);
  }));
test('replacement failure restores the previous release', () =>
  fixture(async (root) => {
    const ops = {
      ...fs,
      renameSync(from, to) {
        if (path.basename(from) === 'output') throw Error('replacement fault');
        return fs.renameSync(from, to);
      }
    };
    await assert.rejects(build({ root, fs: ops }), /replacement fault/);
    previous(root);
  }));
test('rollback failure retains and reports the old release', () =>
  fixture(async (root) => {
    const ops = {
      ...fs,
      renameSync(from, to) {
        if (['output', 'previous-package'].includes(path.basename(from))) throw Error('rename fault');
        return fs.renameSync(from, to);
      }
    };
    await assert.rejects(build({ root, fs: ops }), (error) => {
      assert.match(error.message, /previous package is preserved at/);
      const stage = fs.readdirSync(root).find((file) => file.startsWith('.build-'));
      assert.equal(
        fs.readFileSync(path.join(root, stage, 'previous-package/previous.txt'), 'utf8'),
        'previous valid release'
      );
      return true;
    });
  }));
test('cleanup failure preserves the original build error and reports the staging path', () =>
  fixture(async (root) => {
    const ops = {
      ...fs,
      rmSync() {
        throw Error('cleanup fault');
      }
    };
    await assert.rejects(
      build({
        root,
        fs: ops,
        minify() {
          throw Error('minifier fault');
        }
      }),
      (error) => {
        assert.match(error.message, /minifier fault/);
        assert.match(error.message, /cleanup fault/);
        assert.match(error.message, /\.build-/);
        return true;
      }
    );
    previous(root);
  }));
test('failed first build leaves no partial package', () =>
  fixture(async (root) => {
    fs.rmSync(path.join(root, 'package'), { recursive: true });
    await assert.rejects(
      build({
        root,
        minify() {
          throw Error('minifier fault');
        }
      })
    );
    assert.equal(fs.existsSync(path.join(root, 'package')), false);
  }));

for (const [label, code] of [
  ['runtime error', 'throw Error("staged runtime failure");'],
  ['missing public API', 'module.exports = {};']
]) {
  test('syntax-valid ' + label + ' preserves the previous release', () =>
    fixture(async (root) => {
      await assert.rejects(
        build({
          root,
          minify(input, options) {
            const result = require('terser').minify_sync(input, options);
            result.code = code + '\n//# sourceMappingURL=' + name + '.min.js.map';
            return result;
          }
        })
      );
      previous(root);
    })
  );
}

test('standalone bundles carry the version and complete MIT permission notice', () =>
  fixture(async (root) => {
    await build({ root });
    for (const suffix of ['.js', '.min.js']) {
      const code = fs.readFileSync(path.join(root, 'package/dist', name + suffix), 'utf8');
      assert.ok(code.includes(name + ' v' + require('../package.json').version));
      assert.ok(code.includes('Permission is hereby granted, free of charge'));
      assert.ok(code.includes('THE SOFTWARE IS PROVIDED "AS IS"'));
    }
  }));

test('source-map content accepts checkout line endings but rejects changed source', () =>
  fixture(async (root) => {
    await build({
      root,
      minify(input, options) {
        const result = require('terser').minify_sync(input, options);
        const map = JSON.parse(result.map);
        map.sourcesContent = map.sourcesContent.map((text) => text.replace(/\r?\n/g, '\r\n'));
        result.map = JSON.stringify(map);
        return result;
      }
    });
    const before = fs.readFileSync(path.join(root, 'package/dist', name + '.js'));
    await assert.rejects(
      build({
        root,
        minify(input, options) {
          const result = require('terser').minify_sync(input, options);
          const map = JSON.parse(result.map);
          const source = map.sources.findIndex((file) => file.endsWith('/src/template.js'));
          assert.notEqual(source, -1);
          map.sourcesContent[source] += '\nchanged embedded source';
          result.map = JSON.stringify(map);
          return result;
        }
      }),
      /Source map content does not match src\/template\.js/
    );
    assert.deepEqual(fs.readFileSync(path.join(root, 'package/dist', name + '.js')), before);
  }));

test('a minified map without the readable map as input cannot replace the previous package', () =>
  fixture(async (root) => {
    await assert.rejects(
      build({
        root,
        minify(input, options) {
          return require('terser').minify_sync(input, {
            ...options,
            sourceMap: { ...options.sourceMap, content: null }
          });
        }
      }),
      /Source map omits index\.js: go-template-fn\.min\.js\.map/
    );
    previous(root);
  }));

test('malformed and out-of-bounds source-map segments preserve the previous package', () =>
  fixture(async (root) => {
    // ggggE encodes a coordinate larger than any of the bundle's source ranges.
    for (const [mappings, error] of [
      [(current) => current + ',AA', /Invalid source map segment length/],
      [(current) => current + ',g', /Unterminated source map VLQ/],
      [() => 'ggggggE', /Source map VLQ exceeds 32 bits/],
      [(_current, code) => ';'.repeat(code.split('\n').length) + 'A', /Generated source map line out of bounds/],
      [() => 'ggggE', /Generated source map column out of bounds/],
      [() => 'AggggEAA', /Source map source index out of bounds/],
      [() => 'AAggggEA', /Original source map line out of bounds/],
      [() => 'AAAggggE', /Original source map column out of bounds/],
      [() => 'AAAAggggE', /Source map name index out of bounds/],
      [() => 'A', /Source map has no mapping for index\.js/]
    ]) {
      await assert.rejects(
        build({
          root,
          minify(input, options) {
            const result = require('terser').minify_sync(input, options);
            const map = JSON.parse(result.map);
            map.mappings = mappings(map.mappings, result.code);
            result.map = JSON.stringify(map);
            return result;
          }
        }),
        error
      );
      previous(root);
    }
  }));

for (const failure of [undefined, null, false, 0, '']) {
  test('falsy minifier failure ' + String(failure) + ' cannot report a successful build', () =>
    fixture(async (root) => {
      await assert.rejects(
        build({
          root,
          minify() {
            throw failure;
          }
        }),
        (error) => error === failure
      );
      previous(root);
      assert.deepEqual(
        fs.readdirSync(root).filter((file) => file.startsWith('.build-')),
        []
      );
    })
  );
}

test('cleanup retains a null minifier failure together with the cleanup error', () =>
  fixture(async (root) => {
    const cleanupError = new Error('cleanup denied');
    const ops = {
      ...fs,
      rmSync() {
        throw cleanupError;
      }
    };
    await assert.rejects(
      build({
        root,
        fs: ops,
        minify() {
          throw null;
        }
      }),
      (error) => {
        assert.ok(error instanceof AggregateError);
        assert.deepEqual(error.errors, [null, cleanupError]);
        return true;
      }
    );
    previous(root);
  }));

function withCompiler(compiler) {
  const filename = path.join(__dirname, 'build.js');
  const actualRequire = require('node:module').createRequire(filename);
  const mockedWebpack = Object.assign(() => compiler, { BannerPlugin: class {} });
  const context = {
    module: { exports: {} },
    __dirname,
    process,
    console,
    AggregateError,
    require(name) {
      return name === 'webpack' ? mockedWebpack : actualRequire(name);
    }
  };
  require('node:vm').runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  return context.module.exports.build;
}

for (const closeFails of [false, true]) {
  test('a synchronous null compiler failure survives cleanup: ' + closeFails, () =>
    fixture(async (root) => {
      const cleanupError = new Error('compiler close denied');
      let closed = false;
      const runBuild = withCompiler({
        run() {
          throw null;
        },
        close(done) {
          closed = true;
          done(closeFails ? cleanupError : undefined);
        }
      });
      let minified = false;
      await assert.rejects(
        runBuild({
          root,
          minify() {
            minified = true;
          }
        }),
        (error) => {
          if (!closeFails) return error === null;
          assert.ok(error instanceof AggregateError);
          assert.deepEqual(Array.from(error.errors), [null, cleanupError]);
          return true;
        }
      );
      assert.equal(closed, true);
      assert.equal(minified, false);
      previous(root);
    })
  );
}
