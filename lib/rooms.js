// Who is chatting with whom. Memory only.
const NICKS = ['Robin', 'Heron', 'Maple', 'Pebble', 'Mango', 'Comet', 'Otter', 'Cedar', 'Finch', 'Clover',
  'Biscuit', 'Lantern', 'Monsoon', 'Kite', 'Fig', 'Harbor', 'Sparrow', 'Willow', 'Pepper', 'Marigold'];
const HIDDEN = { country: '', state: '' };

function createRooms({ matcher, getSocket, canRejoin, record }) {
  const rooms = new Set();

  const list = (room) => [...room.sockets];
  const members = (room) => list(room).map((s) => ({
    n: s.data.n, nick: s.data.nick, ...(s.data.entry.show === false ? HIDDEN : s.data.entry.me),
  }));

  function seat(room, socket) {
    const taken = new Set(list(room).map((s) => s.data.nick));
    const free = NICKS.filter((n) => !taken.has(n));
    socket.data.nick = free[Math.floor(Math.random() * free.length)];
    room.sockets.add(socket);
    socket.data.room = room;
    socket.data.n = ++room.last; // numbers are never reused within a chat
  }

  function start(group) {
    const room = { size: group[0].size, sockets: new Set(), last: 0 };
    rooms.add(room);
    const sockets = group.map((e) => getSocket(e.id));
    sockets.forEach((s) => seat(room, s));
    sockets.forEach((s) =>
      s.emit('matched', { you: s.data.n, members: members(room), requeued: s.data.requeued }));
    record(sockets.map((s) => s.data.entry).filter((e) => e.show !== false));
  }

  function join(room, socket) {
    const present = list(room);
    seat(room, socket);
    const all = members(room);
    present.forEach((s) => s.emit('joined', { you: s.data.n, members: all }));
    socket.emit('matched', { you: socket.data.n, members: all, requeued: socket.data.requeued });
    if (socket.data.entry.show !== false) record([socket.data.entry]);
  }

  function fill(room) {
    while (room.sockets.size < room.size) {
      const entry = matcher.takeFor(list(room).map((s) => s.data.entry));
      if (!entry) return;
      join(room, getSocket(entry.id));
    }
  }

  function find(socket, entry, requeued = false) {
    socket.data.entry = entry;
    socket.data.requeued = requeued;
    socket.emit('waiting', { requeued });
    // Empty seats in a running group chat come first.
    const open = [...rooms].filter((r) => r.size === entry.size && r.sockets.size < r.size &&
      list(r).every((s) => matcher.fits(s.data.entry, entry)))
      .sort((a, b) => b.sockets.size - a.sockets.size)[0]; // liveliest room first
    if (open) return join(open, socket);
    const group = matcher.add(entry);
    if (group) start(group);
  }

  function leave(socket) {
    matcher.remove(socket.id);
    const room = socket.data.room;
    if (!room) return;
    room.sockets.delete(socket);
    socket.data.room = null;
    // A short pause before the same people can be matched again.
    for (const other of room.sockets) {
      socket.data.avoid.set(other.id, Date.now() + 20_000);
      other.data.avoid.set(socket.id, Date.now() + 20_000);
      other.emit('left', { n: socket.data.n, nick: socket.data.nick });
    }
    if (room.sockets.size >= 2) return fill(room);
    rooms.delete(room);
    for (const other of room.sockets) {
      other.data.room = null;
      if (canRejoin(other)) find(other, other.data.entry, true);
    }
  }

  return {
    find,
    leave,
    others: (socket) => (socket.data.room ? list(socket.data.room).filter((s) => s !== socket) : []),
    sweep() {
      rooms.forEach(fill);
      matcher.sweep().forEach(start);
    },
  };
}

module.exports = { createRooms };
