'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const codeBlocks = require('../scripts/documentation-code-blocks');
const docsRoot = process.env.TEMPLATE_DOCS_ROOT
  ? path.resolve(process.env.TEMPLATE_DOCS_ROOT)
  : path.resolve(__dirname, '..');
const template = require(path.join(docsRoot, 'index.js'));
const packageFile = path.join(docsRoot, 'package.json');
const packageExports = require(packageFile).exports;
const requireFromPackage = createRequire(packageFile);

function checkedExample(code) {
  code = code
    .replace(/import ([A-Za-z_$][\w$]*) from "go-template-fn";/g, 'const $1 = __template;')
    .replace(/import \{([^}]+)\} from "go-template-fn";/g, 'const {$1} = __template;')
    .replace(/import (template|render) from "go-template-fn\/\1";/g, 'const $1 = require("go-template-fn/$1");');
  const source = ts.createSourceFile('readme.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const statements = [];
  function visit(node) {
    if (ts.isExpressionStatement(node) || ts.isVariableStatement(node)) statements.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  const edits = [];
  let count = 0;
  for (const match of code.matchAll(/\/\/ => ([^\n]+)/g)) {
    const candidates = statements.filter(
      (node) => node.end <= match.index && !code.slice(node.end, match.index).trim()
    );
    const statement = candidates.sort((a, b) => b.end - a.end)[0];
    assert.ok(statement, 'Expected result must follow an executable expression or declaration: ' + match[0]);
    const expected = match[1].trim();
    const throws = /^throws ([A-Za-z_$][\w$]*)$/.exec(expected);
    if (ts.isVariableStatement(statement)) {
      assert.ok(!throws, 'Put exception assertions on expression statements.');
      const declarations = statement.declarationList.declarations;
      assert.equal(declarations.length, 1);
      assert.ok(ts.isIdentifier(declarations[0].name));
      edits.push({
        start: statement.end,
        end: statement.end,
        text: '\n__assert.deepEqual(' + declarations[0].name.text + ', (' + expected + '));'
      });
    } else {
      const expression = statement.expression.getText(source);
      const text = throws
        ? '__assert.throws(() => { ' + expression + '; }, { name: ' + JSON.stringify(throws[1]) + ' });'
        : '__assert.deepEqual((' + expression + '), (' + expected + '));';
      edits.push({ start: statement.getStart(source), end: statement.end, text });
    }
    count++;
  }
  for (const edit of edits.sort((a, b) => b.start - a.start))
    code = code.slice(0, edit.start) + edit.text + code.slice(edit.end);
  const greeting = { textContent: '' };
  let executed = 0;
  vm.runInNewContext(
    code,
    {
      template,
      goTemplateFn: template,
      __template: template,
      __assert: {
        throws(fn, expected) {
          assert.throws(fn, expected);
          executed++;
        },
        // Expected arrays belong to the VM; normalise both realms without losing undefined.
        deepEqual(actual, expected) {
          assert.deepEqual(structuredClone(actual), structuredClone(expected));
          executed++;
        }
      },
      require(name) {
        // The source checkout has no subpath export. Installed examples resolve the actual package entry.
        if (name === 'go-template-fn/template' || name === 'go-template-fn/render') {
          const helper = name.split('/')[1];
          return packageExports ? requireFromPackage(name) : template[helper];
        }
        assert.equal(name, 'go-template-fn');
        return template;
      },
      document: {
        querySelector(selector) {
          assert.equal(selector, '#greeting');
          return greeting;
        }
      },
      console: { error() {} }
    },
    { timeout: 2000 }
  );
  assert.equal(executed, count, 'Every expected result must execute, including those in catch blocks.');
  return count;
}

for (const name of ['README.md', 'docs/API.md']) {
  const readme = fs.readFileSync(path.join(docsRoot, name), 'utf8');
  const blocks = codeBlocks(readme).filter((block) => ['javascript', 'html'].includes(block.language));
  for (const [index, block] of blocks.entries()) {
    const code =
      block.language === 'html'
        ? [...block.code.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).join('\n')
        : block.code;
    test(name + ' example ' + (index + 1) + ' executes its expected results and exceptions', () => {
      assert.ok(checkedExample(code) > 0, 'Every executable README example needs an asserted result.');
    });
  }
}
test('documentation TypeScript snippets compile against the selected declarations', () => {
  require('../scripts/documentation-types')(docsRoot);
});

test('README example assertions reject incorrect values and missing or wrong exceptions', () => {
  assert.throws(() => checkedExample('template("Hello")(); // => "Wrong"'), /Expected values/);
  assert.throws(() => checkedExample('template("Hello"); // => throws TypeError'), /Missing expected exception/);
  assert.throws(() => checkedExample('template(42); // => throws RangeError'), /Expected values/);
  assert.equal(checkedExample('template(42); // => throws TypeError'), 1);
  assert.equal(checkedExample('const result = template("${name}")({name: "Guest"});\n// => "Guest"'), 1);
});

const sourceText = fs.readFileSync(path.join(docsRoot, 'src/template.js'), 'utf8');
let sourceExample = 0;
for (const block of sourceText.matchAll(/\/\*\*([\s\S]*?)\*\//g)) {
  const comment = block[1].replace(/^\s*\* ?/gm, '');
  for (const example of comment.matchAll(/@example(?: <caption>[^\n]*<\/caption>)?\n([\s\S]*?)(?=\n@\w+|$)/g)) {
    const number = ++sourceExample;
    test('source JSDoc example ' + number + ' executes its expected results', () => {
      assert.ok(checkedExample(example[1].trim()) > 0);
    });
  }
}
test('public source documentation contains executable examples', () => {
  assert.ok(sourceExample >= 7);
});
