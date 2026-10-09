'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const codeBlocks = require('./documentation-code-blocks');
module.exports = function checkDocumentationTypes(root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), pkg.name + '-documentation-types-'));
  try {
    const files = [];
    for (const name of ['README.md', 'docs/API.md']) {
      const text = fs.readFileSync(path.join(root, name), 'utf8');
      const blocks = codeBlocks(text).filter((block) => block.language === 'typescript');
      assert.ok(blocks.length, name + ' must include checked TypeScript examples.');
      for (const [index, block] of blocks.entries()) {
        const file = path.join(temporary, name.replace(/[/.]/g, '-') + '-' + index + '.ts');
        const prefix =
          pkg.name === 'go-template-fn' && !/import template/.test(block.code)
            ? 'import template = require("go-template-fn");\n'
            : '';
        fs.writeFileSync(file, prefix + block.code + '\nexport {};\n');
        files.push(file);
      }
    }
    const options = {
      strict: true,
      noEmit: true,
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      esModuleInterop: true,
      types: [],
      noUncheckedIndexedAccess: true,
      exactOptionalPropertyTypes: true,
      baseUrl: root,
      paths: { [pkg.name]: [path.join(root, 'index.d.ts')] }
    };
    const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram(files, options));
    assert.equal(
      diagnostics.length,
      0,
      ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: () => root,
        getCanonicalFileName: (file) => file,
        getNewLine: () => '\n'
      })
    );
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
};
