const test = require('node:test');
const assert = require('node:assert');
const { createMatcher } = require('./matcher');

const person = (id, over = {}) => ({
  id, key: id, size: 2, filter: {}, me: { country: 'IN', state: 'IN-KA' },
  blocked: new Set(), avoid: new Map(), ...over,
});

test('pairs two people', () => {
  const m = createMatcher();
  assert.strictEqual(m.add(person('a')), null);
  assert.strictEqual(m.add(person('b')).length, 2);
});

test('group waits until full', () => {
  const m = createMatcher();
  assert.strictEqual(m.add(person('a', { size: 3 })), null);
  assert.strictEqual(m.add(person('b', { size: 3 })), null);
  assert.strictEqual(m.add(person('c', { size: 3 })).length, 3);
});

test('country and state filters apply both ways', () => {
  const m = createMatcher();
  m.add(person('a', { filter: { country: 'JP' } }));
  assert.strictEqual(m.add(person('b')), null);
  assert.ok(m.add(person('c', { me: { country: 'JP', state: '' } })));
  const s = createMatcher();
  s.add(person('a', { filter: { country: 'IN', state: 'IN-TN' } }));
  assert.strictEqual(s.add(person('b')), null);
});

test('blocked people never meet', () => {
  const m = createMatcher();
  m.add(person('a', { blocked: new Set(['b']) }));
  assert.strictEqual(m.add(person('b')), null);
});

test('skipped partner returns after the pause', () => {
  let t = 0;
  const m = createMatcher(() => t);
  m.add(person('a', { avoid: new Map([['b', 100]]) }));
  assert.strictEqual(m.add(person('b')), null);
  t = 101;
  assert.strictEqual(m.sweep().length, 1);
});

test('same-state chat finds that state, and never a hidden person', () => {
  const tg = { country: 'IN', state: 'IN-TG' };
  const m = createMatcher();
  m.add(person('a', { me: tg, filter: tg }));
  assert.strictEqual(m.add(person('b')), null);
  assert.deepStrictEqual(m.add(person('c', { me: tg, show: false })).map((e) => e.id).sort(), ['b', 'c']); // not 'a'
  assert.deepStrictEqual(m.add(person('d', { me: tg })).map((e) => e.id).sort(), ['a', 'd']);
});
