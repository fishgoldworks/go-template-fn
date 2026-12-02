// Shared by fresh Node processes, VM realms and browser pages; keep Node 8 syntax.
var templateCapabilities = (function () {
  'use strict';

  function preservePlaceholder(_name, placeholder) {
    return placeholder;
  }

  var optionalGlobals = ['Symbol', 'BigInt', 'Proxy', 'Reflect', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Intl'];
  var optionalMembers = [
    'Symbol.toPrimitive',
    'Symbol.iterator',
    'BigInt.asIntN',
    'BigInt.asUintN',
    'Proxy.revocable',
    'Reflect.get',
    'Reflect.getOwnPropertyDescriptor',
    'Array.from',
    'Object.assign',
    'Object.hasOwn'
  ];
  var scenarios = [{ name: 'native-present', missing: [] }];
  optionalGlobals.concat(optionalMembers).forEach(function (name) {
    scenarios.push({ name: 'without-' + name, missing: [name] });
  });
  scenarios.push({ name: 'without-modern-members', missing: optionalMembers });
  scenarios.push({ name: 'without-value-constructors', missing: ['Symbol', 'BigInt', 'Proxy'] });
  scenarios.push({ name: 'without-collections', missing: ['Map', 'Set', 'WeakMap', 'WeakSet'] });
  scenarios.push({
    name: 'without-modern-apis',
    missing: optionalGlobals.concat(['Array.from', 'Object.assign', 'Object.hasOwn'])
  });

  function assert(value, message) {
    if (!value) throw new Error(message);
  }
  function same(actual, expected, message) {
    assert(actual === expected, message);
  }
  function throws(action, predicate, message) {
    var caught = false;
    try {
      action();
    } catch (error) {
      caught = true;
      assert(predicate(error), message + ': wrong error');
    }
    assert(caught, message + ': no error');
  }
  function prepare(host, name) {
    var scenario = scenarios.filter(function (item) {
      return item.name === name;
    })[0];
    assert(scenario, 'Unknown capability scenario: ' + name);
    // Capture caller-owned values before removing globals. Their identities and native
    // coercion hooks still exist when a constructor is unavailable to the library.
    var fixtures = {
      symbol: typeof host.Symbol === 'function' ? host.Symbol('value') : undefined,
      primitiveKey: typeof host.Symbol === 'function' ? host.Symbol.toPrimitive : undefined,
      bigint: typeof host.BigInt === 'function' ? host.BigInt(7) : undefined,
      Proxy: host.Proxy,
      missing: scenario.missing,
      host: host
    };
    var restored = [];
    scenario.missing.forEach(function (name) {
      var parts = name.split('.');
      var owner = host;
      var key = parts[0];
      if (parts.length === 2) {
        owner = host[key];
        if (owner === undefined) return;
        key = parts[1];
        var member = Object.getOwnPropertyDescriptor(owner, key);
        if (member && !member.configurable) {
          // Well-known Symbol properties cannot be deleted. Keep the real constructor
          // callable and its other descriptors, but expose a facade without this member.
          var native = owner;
          var facade = native.bind(null);
          Object.getOwnPropertyNames(native).forEach(function (field) {
            if (field !== key && field !== 'arguments' && field !== 'caller') {
              Object.defineProperty(facade, field, Object.getOwnPropertyDescriptor(native, field));
            }
          });
          assert(facade.prototype === native.prototype, 'Member removal changed the native prototype');
          throws(
            function () {
              return new facade('value');
            },
            function (error) {
              return error.name === 'TypeError';
            },
            'Symbol must remain non-constructible'
          );
          Object.getOwnPropertyNames(native).forEach(function (field) {
            if (field !== key && field !== 'arguments' && field !== 'caller') {
              assert(facade[field] === native[field], 'Member removal changed another property: ' + field);
            }
          });
          restored.push([host, parts[0], Object.getOwnPropertyDescriptor(host, parts[0])]);
          host[parts[0]] = facade;
          assert(facade[key] === undefined, 'Capability was not removed: ' + name);
          return;
        }
      }
      restored.push([owner, key, Object.getOwnPropertyDescriptor(owner, key)]);
      delete owner[key];
      assert(typeof owner[key] === 'undefined', 'Capability was not removed: ' + name);
    });
    fixtures.restore = function () {
      for (var i = restored.length - 1; i >= 0; i--) {
        var entry = restored[i];
        if (entry[2]) Object.defineProperty(entry[0], entry[1], entry[2]);
        else delete entry[0][entry[1]];
      }
    };
    return fixtures;
  }

  function verify(template, fixture) {
    same(typeof template, 'function', 'callable export');
    same(template()(), '', 'nullish template');
    same(template('literal')(), 'literal', 'constant template');
    same(template.render('${x}/${x}', { x: 7 }), '7/7', 'one-shot rendering');
    same(template('${ x }/${y}/${x}').placeholderNames.join(','), 'x,y', 'unique names');
    same(template('${x}/${y}').findMissingNames({ x: undefined }).join(','), 'y', 'presence');
    same(template('${ x }', { resolveMissing: preservePlaceholder })({}), '${ x }', 'preserve policy');
    same(template('${x}/${x}', { resolveMissing: 'throw' })(), 'throw/throw', 'literal replacement');
    var markers = [];
    var rawMissing = template('${ x }/${y}/${x}', {
      outputMode: 'fragments',
      resolveMissing: function (name, placeholder) {
        markers.push(name + ':' + placeholder);
        return name === 'x' ? fixture.symbol : fixture.bigint;
      }
    })();
    same(markers.join(','), 'x:${ x },y:${y},x:${x}', 'resolver occurrence order and exact markers');
    same(rawMissing[0], fixture.symbol, 'resolver symbol or undefined identity');
    same(rawMissing[2], fixture.bigint, 'resolver bigint or undefined identity');
    same(rawMissing[4], fixture.symbol, 'repeated resolver value identity');
    throws(
      function () {
        template('${x}', { requiredNames: 'all' })({});
      },
      function (error) {
        return (
          error.name === 'MissingValueError' &&
          error.code === 'ERR_TEMPLATE_MISSING_VALUE' &&
          error.placeholderName === 'x' &&
          error.message === 'template: missing value for placeholder "x"'
        );
      },
      'missing error'
    );
    [1, [], { startTag: '' }, { outputMode: null }, { requiredNames: 1 }, { resolveMissing: 1 }].forEach(
      function (options) {
        throws(
          function () {
            template('${x}', options);
          },
          function (error) {
            return error.name === 'TypeError';
          },
          'invalid options'
        );
      }
    );
    var special = Object.create(null);
    special.__proto__ = 'safe';
    special.constructor = 'key';
    same(template('${__proto__}/${constructor}')(special), 'safe/key', 'dictionary keys');
    same(
      template('${__proto__}/${constructor}/${ x }', {
        requiredNames: ['__proto__', 'constructor'],
        resolveMissing: preservePlaceholder
      })(special),
      'safe/key/${ x }',
      'required dictionary keys and optional replacement'
    );
    same(template('${x}')(Object.create({ x: 'inherited' })), '', 'own properties only');
    var error = new Error('caller failure');
    var calls = 0;
    var raw = {
      toString: function () {
        calls++;
        return 'X';
      }
    };
    var fn = function () {
      throw error;
    };
    var renderer = template('${x}/${x}', { outputMode: 'fragments' });
    var fragments = renderer({ x: raw });
    same(fragments[0], raw, 'first fragment identity');
    same(fragments[2], raw, 'repeated fragment identity');
    same(calls, 0, 'fragment conversion skipped');
    same(template('${x}', { outputMode: 'fragments' })({ x: fn })[0], fn, 'function identity');
    assert(renderer({ x: raw }) !== fragments, 'fresh fragment arrays');
    same(template('${x}/${x}')({ x: raw }), 'X/X', 'per-occurrence conversion');
    same(calls, 2, 'conversion count');
    var throwing = { toString: fn };
    throws(
      function () {
        template('${x}')({ x: throwing });
      },
      function (e) {
        return e === error;
      },
      'conversion error identity'
    );
    var order = [];
    var values = {};
    Object.defineProperty(values, 'x', {
      enumerable: true,
      get: function () {
        order.push('get');
        return raw;
      }
    });
    same(template('${x}').findMissingNames(values).length, 0, 'getter-free inspection');
    same(order.length, 0, 'inspection does not read values');
    same(template('${x}/${x}')(values), 'X/X', 'getter rendering');
    same(order.join(','), 'get', 'one read per distinct name');
    Object.defineProperty(values, 'bad', { enumerable: true, get: fn });
    throws(
      function () {
        template('${bad}')(values);
      },
      function (e) {
        return e === error;
      },
      'getter error identity'
    );
    var options = {};
    Object.defineProperty(options, 'startTag', { get: fn });
    throws(
      function () {
        template('text', options);
      },
      function (e) {
        return e === error;
      },
      'option error identity'
    );
    var events = [];
    var ordered = {};
    ['x', 'y'].forEach(function (name) {
      Object.defineProperty(ordered, name, {
        enumerable: true,
        get: function () {
          events.push('get:' + name);
          return {
            toString: function () {
              events.push('convert:' + name);
              return name;
            }
          };
        }
      });
    });
    same(template('${x}/${y}/${x}')(ordered), 'x/y/x', 'ordered output');
    same(events.join(','), 'get:x,get:y,convert:x,convert:y,convert:x', 'lookup/conversion order');
    var texts = ['${x}', '${x}/${x}', '${x}/${y}', '${x}/${y}/${z}', '${x}/${y}/${z}/${w}', '${x}/${y}/${x}'];
    texts.forEach(function (text) {
      if (fixture.symbol !== undefined) {
        throws(
          function () {
            template(text)({ x: fixture.symbol });
          },
          function (e) {
            return e.name === 'TypeError';
          },
          'symbol conversion'
        );
        same(template(text, { outputMode: 'fragments' })({ x: fixture.symbol })[0], fixture.symbol, 'symbol identity');
      }
      if (fixture.bigint !== undefined) {
        same(template(text, { outputMode: 'fragments' })({ x: fixture.bigint })[0], fixture.bigint, 'bigint identity');
        same(
          template(text)({ x: fixture.bigint, y: 7, z: 7, w: 7 }),
          text.replace(/\$\{\w\}/g, '7'),
          'bigint coercion'
        );
      }
      if (fixture.primitiveKey !== undefined) {
        var hints = [];
        var hooked = {};
        hooked[fixture.primitiveKey] = function (hint) {
          hints.push(hint);
          return 'X';
        };
        template(text)({ x: hooked });
        hooked[fixture.primitiveKey] = function () {
          throw error;
        };
        same(template(text, { outputMode: 'fragments' })({ x: hooked })[0], hooked, 'hooked fragment identity');
        throws(
          function () {
            template(text)({ x: hooked });
          },
          function (e) {
            return e === error;
          },
          'native hook error identity'
        );
        same(
          hints.join(','),
          text
            .match(/\$\{x\}/g)
            .map(function () {
              return 'string';
            })
            .join(','),
          'coercion hints'
        );
      }
    });
    if (typeof fixture.Proxy === 'function') {
      var proxy = new fixture.Proxy(
        { x: raw },
        {
          getOwnPropertyDescriptor: function () {
            throw error;
          }
        }
      );
      throws(
        function () {
          template('${x}').findMissingNames(proxy);
        },
        function (e) {
          return e === error;
        },
        'proxy descriptor error'
      );
      same(template('${x}', { outputMode: 'fragments' })({ x: proxy })[0], proxy, 'proxy identity');
    }
    fixture.missing.forEach(function (name) {
      var parts = name.split('.');
      var owner = fixture.host[parts[0]];
      assert(
        parts.length === 1 ? owner === undefined : owner === undefined || owner[parts[1]] === undefined,
        'Library restored an absent capability: ' + name
      );
    });
  }
  return { scenarios: scenarios, prepare: prepare, verify: verify };
})();
if (typeof module === 'object') module.exports = templateCapabilities;
