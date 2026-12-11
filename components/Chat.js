'use client';
import { useEffect, useRef, useState } from 'react';

export default function Chat({ socket, match, lines, setLines, typing, name, flag, crowd, onNext, onStop }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const bottom = useRef(null);
  const idle = useRef(null);
  const lastPing = useRef(0);
  const others = match.members.filter((m) => m.n !== match.you);
  const self = match.members.find((m) => m.n === match.you);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [lines, typing]);
  useEffect(() => () => clearTimeout(idle.current), []);

  const stopTyping = () => {
    clearTimeout(idle.current);
    lastPing.current = 0;
    socket.emit('typing', false);
  };

  function type(value) {
    setDraft(value);
    if (!value) return stopTyping();
    if (Date.now() - lastPing.current > 1000) {
      lastPing.current = Date.now();
      socket.emit('typing', true);
    }
    clearTimeout(idle.current);
    idle.current = setTimeout(stopTyping, 2000);
  }

  function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    stopTyping();
    setDraft('');
    socket.emit('msg', text, (res) => {
      setError(res.error || '');
      if (res.error) setDraft(text);
      else setLines((l) => [...l.slice(-199), { from: match.you, text: res.text }]);
    });
  }

  const writers = others.filter((m) => typing.includes(m.n)).map((m) => m.nick);
  const countries = new Set(match.members.map((m) => m.country).filter(Boolean)).size;
  const greeting = others.length === 1
    ? `You're ${self?.nick}. Say hi to ${others[0].nick} from ${flag(others[0].country)} ${name(others[0])}!`
    : `You're ${self?.nick}. Say hi to ${others.length} strangers!`;

  return (
    <main className="chat">
      <div className="roomhead">
        <p>
          <b>{crowd ? 'Crowd room' : 'Chat'}</b> · {match.members.length}{crowd ? '/10' : ''} people
          {countries > 0 && ` · ${countries} ${countries > 1 ? 'countries' : 'country'}`}
        </p>
        <button className="link" onClick={onStop}>Leave chat</button>
      </div>

      <ul className="people">
        {others.map((m) => (
          <li key={m.n}>
            <button title={`${m.nick}, ${name(m)}. Tap to report`} onClick={() => {
              if (confirm(`${m.nick} is from ${name(m)}.\n\nReport ${m.nick} and leave this chat?`)) {
                socket.emit('report', m.n); onStop();
              }
            }}>
              <span className={`avatar c${m.n % 5}`}>{m.nick[0]}</span>
              <span>{flag(m.country)} {m.nick}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="lines" aria-live="polite">
        <p className="system greeting">{greeting}</p>
        {lines.map((l, i) => l.system ? <p key={i} className="system">{l.text}</p> : (
          <p key={i} className={l.from === match.you ? 'mine' : 'theirs'}>
            <b>{l.from === match.you ? 'You' : l.nick}</b>
            <span>{l.text}</span>
          </p>
        ))}
        {writers.length > 0 && (
          <p className="system">{writers.length > 2 ? 'Several people are' : `${writers.join(' and ')} ${writers.length > 1 ? 'are' : 'is'}`} typing…</p>
        )}
        <div ref={bottom} />
      </div>

      <p className="notice" role="alert">{error}</p>
      <form onSubmit={send}>
        <button type="button" onClick={onNext}>Skip</button>
        <input value={draft} onChange={(e) => type(e.target.value)} maxLength={500}
          aria-label="Message" placeholder="Say something…" enterKeyHint="send" />
        <button className="primary">Send</button>
      </form>
    </main>
  );
}
