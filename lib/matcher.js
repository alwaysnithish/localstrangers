// In-memory matchmaking. Nothing here is ever written to disk.
// Someone who hides their place never matches a place filter, or it would give them away.
const wants = (a, b) =>
  (!a.filter.country || (b.show !== false && a.filter.country === b.me.country)) &&
  (!a.filter.state || (b.show !== false && a.filter.state === b.me.state));

const CROWD = 10; // a crowd room opens with two people and fills up as others arrive

function createMatcher(now = Date.now) {
  const queue = [];

  const compatible = (a, b) =>
    a.size === b.size &&
    wants(a, b) && wants(b, a) &&
    !a.blocked.has(b.key) && !b.blocked.has(a.key) &&
    !((a.avoid.get(b.id) || 0) > now()) && !((b.avoid.get(a.id) || 0) > now());

  function remove(id) {
    const i = queue.findIndex((e) => e.id === id);
    if (i >= 0) queue.splice(i, 1);
  }

  function formAround(seed) {
    const group = [seed];
    for (const other of queue) {
      if (group.length === seed.size) break;
      if (other !== seed && group.every((m) => compatible(m, other))) group.push(other);
    }
    if (group.length < (seed.size === CROWD ? 2 : seed.size)) return null;
    group.forEach((m) => remove(m.id));
    return group;
  }

  return {
    remove,
    fits: compatible,
    // Takes the longest-waiting person who suits everyone already in a chat.
    takeFor(members) {
      const found = queue.find((e) => members.every((m) => compatible(m, e)));
      if (found) remove(found.id);
      return found;
    },
    add(entry) {
      remove(entry.id);
      queue.push(entry);
      return formAround(entry);
    },
    // Retries people who were waiting out a "don't rematch" pause.
    sweep() {
      const groups = [];
      for (const entry of [...queue]) {
        if (!queue.includes(entry)) continue;
        const g = formAround(entry);
        if (g) groups.push(g);
      }
      return groups;
    },
  };
}

module.exports = { createMatcher, CROWD };
