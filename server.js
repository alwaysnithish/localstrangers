const { loadEnvConfig } = require('@next/env');
const dev = process.env.NODE_ENV !== 'production';
loadEnvConfig(__dirname, dev);

const http = require('http');
const crypto = require('crypto');
const next = require('next');
const { Server } = require('socket.io');
const { neon } = require('@neondatabase/serverless');
const { createMatcher } = require('./lib/matcher');
const { createRooms } = require('./lib/rooms');
const { isAbusive } = require('./lib/clean');

const SECRET = process.env.TURNSTILE_SECRET_KEY || '';

if (!dev && !SECRET) {
  throw new Error('TURNSTILE_SECRET_KEY is required in production');
}

const regions = require('./public/maps/regions.json');
const sql = process.env.DATABASE_URL
  ? neon(process.env.DATABASE_URL)
  : null;

const trustCf = process.env.TRUST_CLOUDFLARE === '1';

const salt = crypto.randomBytes(16);
const hash = (v) =>
  crypto.createHash('sha256').update(salt).update(v).digest('hex');

const matcher = createMatcher();
const reports = new Map();
const banned = new Map();
const perIp = new Map();

const HOUR = 3600_000;

const LINK =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|in|io|me|co|xyz|ly|gg)\b)/i;

const ipOf = (s) =>
  (trustCf && s.handshake.headers['cf-connecting-ip']) ||
  s.handshake.address;

function cleanPlace(p = {}) {
  const country = Object.hasOwn(regions, p?.country)
    ? p.country
    : '';

  const state =
    country &&
    regions[country].states.some(([c]) => c === p.state)
      ? p.state
      : '';

  return { country, state };
}

// Turnstile verification
// Bypassed locally, enforced in production.
async function verify(token, ip) {
  if (dev) return true;

  if (
    typeof token !== 'string' ||
    !token ||
    token.length > 2048
  ) {
    return false;
  }

  try {
    const response = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          secret: SECRET,
          response: token,
          remoteip: ip,
        }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      console.error('Turnstile HTTP error:', response.status);
      return false;
    }

    const result = await response.json();

    if (result.success !== true) {
      console.warn(
        'Turnstile verification failed:',
        result['error-codes']
      );
      return false;
    }

    return true;

  } catch (error) {
    console.error(
      'Turnstile request failed:',
      error.message
    );

    return false;
  }
}

async function record(members) {
  if (!sql) return;

  try {
    for (const { me } of members) {
      await sql`
        insert into region_stats (country, state, chats)
        values (${me.country}, ${me.state}, 1)
        on conflict (country, state)
        do update set chats = region_stats.chats + 1
      `;
    }
  } catch (error) {
    console.error('stats write failed:', error.message);
  }
}

const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {

  const server = http.createServer((req, res) =>
    handle(req, res)
  );

  const io = new Server(server, {
    path: '/live',
    maxHttpBufferSize: 4096,

    allowRequest: (req, callback) => {
      callback(
        null,
        !process.env.SITE_ORIGIN ||
        req.headers.origin === process.env.SITE_ORIGIN
      );
    },
  });

  const online = () =>
    io.emit('online', io.of('/').sockets.size);

  const rooms = createRooms({
    matcher,
    record,

    getSocket: (id) =>
      io.of('/').sockets.get(id),

    canRejoin: (sock) =>
      sock.connected &&
      !((banned.get(sock.data.key) || 0) > Date.now()),
  });

  // Authentication middleware
  io.use(async (socket, nextStep) => {
    try {
      const ip = ipOf(socket);
      const key = hash(ip);

      if ((banned.get(key) || 0) > Date.now()) {
        return nextStep(new Error('banned'));
      }

      if ((perIp.get(key) || 0) >= 5) {
        return nextStep(new Error('too-many'));
      }

      const valid = await verify(
        socket.handshake.auth?.token,
        ip
      );

      if (!valid) {
        return nextStep(new Error('check-failed'));
      }

      socket.data = {
        key,
        room: null,
        blocked: new Set(),
        avoid: new Map(),
        sent: [],
        me: {},
      };

      return nextStep();

    } catch (error) {
      console.error(
        'Socket authentication failed:',
        error.message
      );

      return nextStep(
        new Error('authentication-failed')
      );
    }
  });

  io.on('connection', (socket) => {
    const { key } = socket.data;

    perIp.set(
      key,
      (perIp.get(key) || 0) + 1
    );

    const header = trustCf
      ? socket.handshake.headers['cf-ipcountry']
      : '';

    const detected = Object.hasOwn(regions, header)
      ? header
      : '';

    socket.emit('hello', {
      country: detected,
    });

    online();

    let lastFind = 0;

    socket.on('find', (req) => {
      if (Date.now() - lastFind < 700) return;

      lastFind = Date.now();

      const me = cleanPlace({
        country: detected || req?.me?.country,
        state: req?.me?.state,
      });

      if (!me.country) {
        return socket.emit(
          'notice',
          'Choose your country first.'
        );
      }

      rooms.leave(socket);

      const size = [2, 3, 4, 5, 6, 10].includes(req?.size)
        ? req.size
        : 2;

      const show = req?.show !== false;

      const filter = show
        ? cleanPlace(req?.filter)
        : { country: '', state: '' };

      if (
        filter.state &&
        (
          filter.state !== me.state ||
          filter.country !== me.country
        )
      ) {
        return socket.emit(
          'notice',
          'Select that state as your own to chat there.'
        );
      }

      rooms.find(socket, {
        id: socket.id,
        key,
        size,
        me,
        show,
        filter,
        blocked: socket.data.blocked,
        avoid: socket.data.avoid,
      });
    });

    socket.on('msg', (text, ack) => {
      const reply =
        typeof ack === 'function' ? ack : () => {};

      const { room, n, nick, sent } = socket.data;

      if (!room || typeof text !== 'string') {
        return reply({ error: 'Not sent.' });
      }

      const body = text.trim().slice(0, 500);

      if (!body) {
        return reply({ error: 'Not sent.' });
      }

      if (LINK.test(body)) {
        return reply({
          error: 'Links are not allowed here.',
        });
      }

      if (isAbusive(body)) {
        return reply({
          error: 'That word is not allowed here.',
        });
      }

      const now = Date.now();

      while (
        sent.length &&
        now - sent[0] > 5000
      ) {
        sent.shift();
      }

      if (sent.length >= 8) {
        return reply({
          error: 'Slow down a little.',
        });
      }

      sent.push(now);

      rooms.others(socket).forEach((other) => {
        other.emit('msg', {
          from: n,
          nick,
          text: body,
        });
      });

      reply({ text: body });
    });

    socket.on('typing', (on) => {
      const { room, n } = socket.data;

      if (room) {
        rooms.others(socket).forEach((other) => {
          other.emit('typing', {
            from: n,
            on: !!on,
          });
        });
      }
    });

    socket.on('stop', () =>
      rooms.leave(socket)
    );

    socket.on('report', (n) => {
      const target = rooms
        .others(socket)
        .find((other) => other.data.n === n);

      if (!target) return;

      const bad = target.data.key;

      socket.data.blocked.add(bad);

      const seen = reports.get(bad) || new Map();

      seen.set(key, Date.now());
      reports.set(bad, seen);

      const ban =
        [...seen.values()].filter(
          (time) => Date.now() - time < HOUR
        ).length >= 3;

      if (ban) {
        banned.set(bad, Date.now() + HOUR);
      }

      rooms.leave(socket);

      if (ban) {
        rooms.leave(target);
        target.disconnect(true);
      }
    });

    socket.on('disconnect', () => {
      rooms.leave(socket);

      const left =
        (perIp.get(key) || 1) - 1;

      if (left > 0) {
        perIp.set(key, left);
      } else {
        perIp.delete(key);
      }

      online();
    });
  });

  setInterval(() => {
    rooms.sweep();
  }, 1000);

  setInterval(() => {
    const now = Date.now();

    for (const [key, until] of banned) {
      if (until < now) {
        banned.delete(key);
      }
    }

    for (const [key, seen] of reports) {
      if (
        [...seen.values()].every(
          (time) => now - time > HOUR
        )
      ) {
        reports.delete(key);
      }
    }
  }, 600_000);

  const port = Number(process.env.PORT) || 3000;

  server.listen(port, () => {
    console.log(
      `Elsewhere on http://localhost:${port}`
    );

    console.log(
      dev
        ? 'Turnstile verification is bypassed in local development.'
        : 'Turnstile verification is enabled.'
    );
  });

});
