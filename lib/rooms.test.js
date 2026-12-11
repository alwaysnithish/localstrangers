const test = require('node:test');
const assert = require('node:assert');
const { createMatcher } = require('./matcher');
const { createRooms } = require('./rooms');

function setup() {
  const all = new Map();
  const rooms = createRooms({
    matcher: createMatcher(), getSocket: (id) => all.get(id), canRejoin: () => true, record: () => {},
  });
  const add = (id, size = 2) => {
    const s = { id, got: [], data: { blocked: new Set(), avoid: new Map() }, emit(e, d) { this.got.push([e, d]); } };
    all.set(id, s);
    rooms.find(s, { id, key: id, size, filter: {}, me: { country: 'IN', state: '' }, blocked: s.data.blocked, avoid: s.data.avoid });
    return s;
  };
  return { rooms, add };
}
const partners = (rooms, s) => rooms.others(s).map((o) => o.id).sort();

test('the person left behind gets whoever is waiting, instantly', () => {
  const { rooms, add } = setup();
  const a = add('a'), b = add('b'), c = add('c');
  rooms.leave(a);
  assert.deepStrictEqual(partners(rooms, b), ['c']);
  assert.deepStrictEqual(partners(rooms, c), ['b']);
  assert.strictEqual(b.got.at(-1)[1].requeued, true);
});

test('with nobody waiting, they join the queue for the next arrival', () => {
  const { rooms, add } = setup();
  const a = add('a'), b = add('b');
  rooms.leave(a);
  assert.deepStrictEqual(partners(rooms, b), []);
  add('c');
  assert.deepStrictEqual(partners(rooms, b), ['c']);
});

test('an empty group seat is refilled', () => {
  const { rooms, add } = setup();
  const a = add('a', 3), b = add('b', 3);
  add('c', 3);
  add('d', 3);
  rooms.leave(a);
  assert.deepStrictEqual(partners(rooms, b), ['c', 'd']);
});

test('a crowd room opens with two and fills to ten', () => {
  const { rooms, add } = setup();
  const first = add('p1', 10);
  for (let i = 2; i <= 11; i++) add(`p${i}`, 10);
  assert.strictEqual(rooms.others(first).length, 9);
  const nicks = first.data.room && [first, ...rooms.others(first)].map((s) => s.data.nick);
  assert.strictEqual(new Set(nicks).size, 10);
});
