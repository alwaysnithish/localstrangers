'use client';
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import PlacesMap from '@/components/PlacesMap';
import Support from '@/components/Support';
import Chat from '@/components/Chat';

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
  (process.env.NODE_ENV !== 'production' ? '1x00000000000000000000AA' : '');
const SAVED = 'elsewhere-places';

export default function Home() {
  const [regions, setRegions] = useState({});
  const [status, setStatus] = useState('checking'); // checking | lobby | waiting | chat | offline
  const [online, setOnline] = useState(null);
  const [detected, setDetected] = useState('');
  const [me, setMe] = useState({ country: '', state: '' });
  const [reach, setReach] = useState('world'); // world | mine | state | country code
  const [show, setShow] = useState(true);
  const [size, setSize] = useState(2);
  const [adult, setAdult] = useState(false);
  const [match, setMatch] = useState(null);
  const [lines, setLines] = useState([]);
  const [typing, setTyping] = useState([]);
  const [places, setPlaces] = useState([]);
  const [notice, setNotice] = useState('');
  const socket = useRef(null);
  const box = useRef(null);

  const flag = (cc) => (cc ? String.fromCodePoint(...[...cc].map((x) => 127397 + x.charCodeAt(0))) : '🌐');
  const name = (p) => {
    const c = regions[p?.country];
    if (!c) return 'somewhere';
    const st = c.states.find(([id]) => id === p.state);
    return st ? `${st[1]}, ${c.name}` : c.name;
  };
  const stateName = regions[me.country]?.states.find(([id]) => id === me.state)?.[1];
  const countries = Object.entries(regions).sort((a, b) => a[1].name.localeCompare(b[1].name));
  // Fall back to the world if the earlier choice no longer applies.
  const choice = !show || (reach === 'state' && !stateName) ? 'world' : reach;
  const filter = choice === 'world' ? {}
    : choice === 'mine' ? { country: me.country }
    : choice === 'state' ? { country: me.country, state: me.state }
    : { country: choice };

  useEffect(() => {
    fetch('/maps/regions.json').then((r) => r.json()).then(setRegions);
    try { setPlaces(JSON.parse(localStorage.getItem(SAVED)) || []); } catch {}
  }, []);

  useEffect(() => {
    let widget, timer, closed = false;
    const s = io({ path: '/live', autoConnect: false, reconnection: false });
    socket.current = s;
    const add = (line) => setLines((l) => [...l.slice(-199), line]);

    s.on('hello', ({ country }) => {
      setDetected(country);
      if (country) setMe((m) => ({ country, state: m.country === country ? m.state : '' }));
      setStatus('lobby');
    });
    s.on('online', setOnline);
    s.on('waiting', (data) => {
      setStatus('waiting'); setLines([]); setTyping([]); setMatch(null);
      setNotice(data?.requeued ? 'The stranger left. Finding you someone new.' : '');
    });
    const remember = (data) => {
      const found = data.members.filter((m) => m.n !== data.you)
        .flatMap((m) => [m.country, m.state]).filter(Boolean);
      setPlaces((old) => {
        const all = [...new Set([...old, ...found])];
        try { localStorage.setItem(SAVED, JSON.stringify(all)); } catch {}
        return all;
      });
    };
    s.on('matched', (data) => {
      setMatch(data);
      setStatus('chat');
      if (data.requeued) setLines([{ system: true, text: 'The last stranger left. You are with someone new.' }]);
      remember(data);
    });
    s.on('joined', (data) => {
      setMatch(data);
      add({ system: true, text: 'A new stranger joined.' });
      remember(data);
    });
    s.on('msg', (m) => { add(m); setTyping((t) => t.filter((n) => n !== m.from)); });
    s.on('typing', ({ from, on }) =>
      setTyping((t) => (on ? [...new Set([...t, from])] : t.filter((n) => n !== from))));
    s.on('left', ({ n, nick }) => {
      add({ system: true, text: `${nick} left.` });
      setTyping((t) => t.filter((x) => x !== n));
      setMatch((m) => m && { ...m, members: m.members.filter((p) => p.n !== n) });
    });
    s.on('notice', setNotice);

    // Turnstile runs on every visit. Each token works once.
    const retry = () => {
      if (closed) return;
      setStatus('offline');
      setTimeout(() => { if (!closed) { setStatus('checking'); window.turnstile?.reset(widget); } }, 3000);
    };
    s.on('disconnect', retry);
    s.on('connect_error', retry);

    const render = () => {
      if (!window.turnstile) return void (timer = setTimeout(render, 150));
      widget = window.turnstile.render(box.current, {
        sitekey: SITE_KEY,
        callback: (token) => { s.auth = { token }; s.connect(); },
      });
    };
    if (!document.getElementById('cf-turnstile')) {
      const tag = document.createElement('script');
      tag.id = 'cf-turnstile';
      tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      document.head.appendChild(tag);
    }
    render();

    return () => {
      closed = true;
      clearTimeout(timer);
      if (widget !== undefined) window.turnstile?.remove(widget);
      s.disconnect();
    };
  }, []);

  const find = () => { setNotice(''); socket.current.emit('find', { size, me, show, filter }); };
  const stop = () => { socket.current.emit('stop'); setStatus('lobby'); setLines([]); setMatch(null); };
  const inChat = status === 'chat';

  return (
    <div className={inChat && match ? 'shell chatting' : 'shell'}>
      <header>
        <strong className="brand">Elsewhere</strong>
        <span className="online">{online === null ? '' : `${online.toLocaleString('en-IN')} online`}</span>
      </header>

      {!inChat && (
        <aside className="banner">
          <p>Servers cost money. If you can help, Elsewhere stays running.</p>
          <Support />
        </aside>
      )}

      <div ref={box} className="check" hidden={status !== 'checking'} />

      {inChat && match ? (
        <Chat socket={socket.current} match={match} lines={lines} setLines={setLines}
          typing={typing} name={name} flag={flag} crowd={size === 10} onNext={find} onStop={stop} />
      ) : (
        <main className="lobby">
          <section className="setup">
            <h1>Say hello to someone far away.</h1>
            <p>Anonymous, text only. No names, no sign-up, and messages are never saved.</p>
            {status === 'waiting' ? (
              <>
                <p role="status">
                  Looking for {size === 10 ? 'people' : size === 2 ? 'a stranger' : `${size - 1} strangers`}
                  {choice === 'state' ? ` in ${stateName}` : ''}…
                </p>
                <p className="notice">{notice}</p>
                <button onClick={stop}>Stop looking</button>
              </>
            ) : (
              <>
                <Place label="You are in" regions={regions} value={me} onChange={setMe}
                  locked={!!detected} empty="Choose your country" stateEmpty="Choose your state (optional)" />
                <fieldset className="place">
                  <legend>Others see</legend>
                  <select aria-label="What others see" value={show ? 'show' : 'hide'} onChange={(e) => setShow(e.target.value === 'show')}>
                    <option value="show">{stateName ? 'My state and country' : 'My country'}</option>
                    <option value="hide">Nothing, stay anonymous</option>
                  </select>
                </fieldset>
                <fieldset className="place">
                  <legend>Chat with</legend>
                  <select aria-label="Chat with" value={choice} disabled={!show} onChange={(e) => setReach(e.target.value)}>
                    <option value="world">The whole world</option>
                    {stateName && <option value="state">Only {stateName}</option>}
                    {regions[me.country] && <option value="mine">Only {regions[me.country].name}</option>}
                    <optgroup label="Another country">
                      {countries.filter(([id]) => id !== me.country)
                        .map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
                    </optgroup>
                  </select>
                </fieldset>
                <fieldset className="sizes">
                  <legend>People in the chat</legend>
                  {[2, 3, 4, 5, 6, 10].map((n) => (
                    <label key={n}>
                      <input type="radio" name="size" checked={size === n} onChange={() => setSize(n)} />
                      <span>{n === 10 ? 'Crowd room, up to 10' : n}</span>
                    </label>
                  ))}
                </fieldset>
                <label className="agree">
                  <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
                  I'm 18 or older and I'll be decent to people.
                </label>
                <button className="primary" disabled={status !== 'lobby' || !adult || !me.country} onClick={find}>
                  {status === 'checking' ? 'Checking your browser…' : status === 'offline' ? 'Reconnecting…' : 'Start chatting'}
                </button>
                <p className="notice" role="alert">{notice}</p>
              </>
            )}
          </section>
          <PlacesMap regions={regions} places={places} />
        </main>
      )}

      <footer>
        No account. Chats are never saved. Your map stays in this browser, and we only count chats per region.
        Strangers can screenshot, so don't share personal details.
      </footer>
    </div>
  );
}

function Place({ label, regions, value, onChange, locked, empty, stateEmpty }) {
  const countries = Object.entries(regions).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const states = regions[value.country]?.states || [];
  return (
    <fieldset className="place">
      <legend>{label}</legend>
      <select aria-label={`${label}: country`} value={value.country} disabled={locked}
        onChange={(e) => onChange({ country: e.target.value, state: '' })}>
        <option value="">{empty}</option>
        {countries.map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
      </select>
      {states.length > 0 && (
        <select aria-label={`${label}: state`} value={value.state}
          onChange={(e) => onChange({ ...value, state: e.target.value })}>
          <option value="">{stateEmpty}</option>
          {states.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
      )}
    </fieldset>
  );
}
