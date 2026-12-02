/* Runs against the actual browser global, not a simulated DOM. */
(function () {
  'use strict';

  var template = window.goTemplateFn;

  function preservePlaceholder(_name, placeholder) {
    return placeholder;
  }
  function missingOptions(policy, outputMode) {
    return {
      requiredNames: policy === 'throw' ? 'all' : undefined,
      resolveMissing: policy === 'preserve' ? preservePlaceholder : undefined,
      outputMode: outputMode
    };
  }

  var results = [];
  function test(name, fn) {
    try {
      fn();
      results.push({ name: name, pass: true });
    } catch (error) {
      results.push({ name: name, pass: false, error: error.name + ': ' + error.message });
    }
  }
  function equal(actual, expected) {
    if (JSON.stringify(actual) !== JSON.stringify(expected))
      throw new Error('Expected ' + JSON.stringify(expected) + ', received ' + JSON.stringify(actual));
  }
  function throwsTypeError(fn) {
    try {
      fn();
    } catch (error) {
      if (error instanceof TypeError) return;
      throw error;
    }
    throw new Error('Expected TypeError');
  }
  test('one-shot helper identity is read-only', function () {
    var render = template.render;
    throwsTypeError(function () {
      template.render = function () {};
    });
    throwsTypeError(function () {
      render.render = function () {};
    });
    if (template.render !== render || render.render !== render) throw new Error('Helper identity changed');
  });
  var all = document.all;
  test('genuine browser HTMLDDA fixture', function () {
    if (all === undefined || all === null || !(all == null) || typeof all !== 'undefined')
      throw new Error('Not HTMLDDA');
  });
  var calls = {
    compiler: function (text, options) {
      return template(text, options);
    },
    render: function (text, options) {
      return template.render(text, {}, options);
    },
    names: function (text, options) {
      return template(text, options).placeholderNames;
    },
    findMissingNames: function (text, options) {
      return template(text, options).findMissingNames({});
    }
  };
  Object.keys(calls).forEach(function (name) {
    test(name + ' rejects document.all as template text', function () {
      throwsTypeError(function () {
        calls[name](all);
      });
    });
    test(name + ' validates template text before option getters', function () {
      var reads = 0;
      throwsTypeError(function () {
        calls[name](all, {
          get startTag() {
            reads++;
            return '${';
          }
        });
      });
      equal(reads, 0);
    });
    test(name + ' rejects document.all as options', function () {
      throwsTypeError(function () {
        calls[name]('${x}', all);
      });
    });
  });
  // HTMLDDA must not be mistaken for an omitted option value after minification.
  Object.keys(calls).forEach(function (name) {
    ['startTag', 'endTag'].forEach(function (key) {
      test(name + ' rejects document.all as ' + key, function () {
        var options = {};
        options[key] = all;
        throwsTypeError(function () {
          calls[name]('${x}', options);
        });
        options[key] = undefined;
        var result = calls[name]('${x}', options);
        if (typeof result === 'function') result = result();
        equal(result, name === 'compiler' || name === 'render' ? '' : ['x']);
      });
    });
  });
  ['compiler', 'render'].forEach(function (name) {
    ['outputMode', 'requiredNames', 'resolveMissing'].forEach(function (key) {
      test(name + ' rejects document.all as ' + key, function () {
        var options = {};
        options[key] = all;
        throwsTypeError(function () {
          calls[name]('${x}', options);
        });
        options[key] = undefined;
        var result = calls[name]('${x}', options);
        if (typeof result === 'function') result = result();
        equal(result, '');
      });
    });
  });
  [undefined, null, ''].forEach(function (text, i) {
    test('actual nullish/empty text stays valid ' + i, function () {
      equal(template(text)(), '');
      equal(template.render(text), '');
      equal(template(text).placeholderNames, []);
      equal(template(text).findMissingNames({}), []);
    });
  });
  test('missing-name inspection requires object values and accepts supplied HTMLDDA properties', function () {
    var renderer = template('${x}/${y}');
    throwsTypeError(function () {
      renderer.findMissingNames(all);
    });
    throwsTypeError(function () {
      template('constant').findMissingNames(all);
    });
    equal(renderer.findMissingNames({ x: all }), ['y']);
  });
  ['empty', 'preserve', 'throw'].forEach(function (missing) {
    ['A${x}B', '${x}/${x}', '${x}${y}', '${x}${y}${z}', '${x}${y}${z}${w}'].forEach(function (text) {
      test('HTMLDDA value is not nullish: ' + missing + ': ' + text, function () {
        var values = { x: all, y: 'Y', z: 'Z', w: 'W' };
        var expected = text.replace(/\$\{(\w)\}/g, function (_, name) {
          return ''.concat(values[name]);
        });
        equal(template.render(text, values, missingOptions(missing)), expected);
        var fragments = template.render(text, values, missingOptions(missing, 'fragments'));
        if (fragments.indexOf(all) < 0) throw new Error('Lost HTMLDDA identity');
      });
    });
  });
  test('preserved exact source markers', function () {
    equal(template.render('${ x }/${x}', {}, { resolveMissing: preservePlaceholder }), '${ x }/${x}');
  });
  test('selected required names accept HTMLDDA alongside optional fallback', function () {
    var report = template('${ optional }/${required}', {
      requiredNames: ['required'],
      outputMode: 'fragments',
      resolveMissing: preservePlaceholder
    })({ required: all });
    equal(report.slice(0, 2), ['${ optional }', '/']);
    if (report[2] !== all) throw new Error('Lost required HTMLDDA value');
  });
  test('resolver output retains browser-only values and occurrence order', function () {
    var markers = [];
    var result = template.render(
      '${ x }/${y}/${x}',
      {},
      {
        outputMode: 'fragments',
        resolveMissing: function (name, placeholder) {
          markers.push(placeholder);
          return name === 'x' ? all : undefined;
        }
      }
    );
    equal(markers, ['${ x }', '${y}', '${x}']);
    if (result[0] !== all || result[2] !== undefined || result[4] !== all) throw new Error('Lost resolver value');
  });
  test('missing error fields', function () {
    try {
      template.render('${x}', {}, { requiredNames: 'all' });
    } catch (error) {
      if (error.code === 'ERR_TEMPLATE_MISSING_VALUE' && error.placeholderName === 'x') return;
      throw error;
    }
    throw new Error('No missing error');
  });
  test('inspection never invokes ordinary value getters', function () {
    var n = 0;
    equal(
      template('${x}${y}').findMissingNames({
        get x() {
          n++;
          throw new Error('must not run');
        }
      }),
      ['y']
    );
    equal(n, 0);
  });
  test('symbol error follows property resolution', function () {
    var n = 0;
    throwsTypeError(function () {
      template.render('${x}${y}', {
        x: Symbol(),
        get y() {
          n++;
          return 'Y';
        }
      });
    });
    equal(n, 1);
  });
  test('fresh fragment arrays preserve DOM identity', function () {
    var render = template('${node}/${node}', { outputMode: 'fragments' });
    var a = render({ node: document.body }),
      b = render({ node: document.body });
    if (a === b || a[0] !== document.body || a[2] !== document.body) throw new Error('Fragment identity changed');
  });
  var seed = 51276;
  function rnd(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  var pool = ['a', 'b', 'undef', 'nil', '0', '__proto__', 'absent', 'hidden', 'a.b', '名字'];
  var values = Object.assign(Object.create({ hidden: 'inherited' }), {
    a: 'A',
    b: 0,
    undef: undefined,
    nil: null,
    0: false,
    'a.b': 'flat',
    名字: '名字'
  });
  Object.defineProperty(values, '__proto__', { value: 'safe', enumerable: true });
  for (var k = 0; k < 300; k++)
    (function (index) {
      var names = [],
        text = '',
        count = 1 + rnd(8);
      for (var j = 0; j < count; j++) {
        var name = pool[rnd(pool.length)];
        names.push(name);
        text += 'L${ ' + name + ' }';
      }
      text += 'R';
      var distinct = Array.from(new Set(names));
      var absent = distinct.filter(function (name) {
        return !Object.prototype.propertyIsEnumerable.call(values, name);
      });
      test('generated names ' + index, function () {
        equal(template(text).placeholderNames, distinct);
      });
      test('generated absent names ' + index, function () {
        equal(template(text).findMissingNames(values), absent);
      });
      ['empty', 'preserve', 'throw'].forEach(function (missing) {
        test('generated rendering ' + index + ':' + missing, function () {
          if (missing === 'throw' && absent.length) {
            try {
              template.render(text, values, missingOptions(missing));
            } catch (error) {
              equal(error.code, 'ERR_TEMPLATE_MISSING_VALUE');
              equal(error.placeholderName, absent[0]);
              return;
            }
            throw new Error('No missing error');
          }
          var expected = text.replace(/\$\{ ([^}]+) \}/g, function (raw, name) {
            return Object.prototype.propertyIsEnumerable.call(values, name)
              ? values[name] == null
                ? ''
                : String(values[name])
              : missing === 'preserve'
                ? raw
                : '';
          });
          equal(template.render(text, values, missingOptions(missing)), expected);
        });
      });
    })(k);
  var output = document.createElement('pre');
  output.id = 'template-test-results';
  output.textContent = JSON.stringify({
    userAgent: navigator.userAgent,
    total: results.length,
    passed: results.filter(function (x) {
      return x.pass;
    }).length,
    failures: results.filter(function (x) {
      return !x.pass;
    })
  });
  document.body.appendChild(output);
})();
