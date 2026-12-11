'use client';
import { useEffect, useState } from 'react';

// Flat projection with longitude squeezed by latitude so countries keep their shape.
function draw(features) {
  const xs = [], ys = [];
  features.forEach((f) => f.polys.forEach((p) => p[0].forEach(([x, y]) => { xs.push(x); ys.push(y); })));
  const min = (a) => a.reduce((m, v) => Math.min(m, v), Infinity);
  const max = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);
  // Countries that cross the date line (US, Russia, Fiji) get unwrapped.
  const wrap = features.length > 1 && features.length < 150 && max(xs) - min(xs) > 300;
  const fx = (x) => (wrap && x < 0 ? x + 360 : x);
  const wx = xs.map(fx);
  const k = Math.max(0.35, Math.cos(((min(ys) + max(ys)) / 2) * Math.PI / 180));
  const left = min(wx) * k, top = -max(ys);
  const box = `${left} ${top} ${max(wx) * k - left} ${max(ys) - min(ys)}`;
  const paths = features.map((f) => ({
    ...f,
    d: f.polys.map((p) => p.map((r) =>
      'M' + r.map(([x, y]) => `${(fx(x) * k).toFixed(2)},${(-y).toFixed(2)}`).join('L') + 'Z').join('')).join(''),
  }));
  return { box, paths };
}

export default function PlacesMap({ regions, places }) {
  const [tab, setTab] = useState('mine');
  const [country, setCountry] = useState('');
  const [map, setMap] = useState(null);
  const [totals, setTotals] = useState([]);

  useEffect(() => {
    let stale = false;
    setMap(null);
    fetch(country ? `/maps/states/${country}.json` : '/maps/world.json')
      .then((r) => r.json())
      .then((f) => { if (!stale) setMap(draw(f)); })
      .catch(() => {});
    return () => { stale = true; };
  }, [country]);

  useEffect(() => {
    if (tab === 'all') fetch('/api/stats').then((r) => r.json()).then(setTotals).catch(() => {});
  }, [tab]);

  const lit = new Set(tab === 'mine' ? places : totals.flatMap((t) => [t.country, t.state]));
  const count = places.filter((p) => !p.includes('-')).length;

  return (
    <section className="atlas">
      <div className="tabs">
        <button aria-pressed={tab === 'mine'} onClick={() => setTab('mine')}>Your map</button>
        <button aria-pressed={tab === 'all'} onClick={() => setTab('all')}>Everyone's map</button>
      </div>
      {tab === 'mine' && (
        <>
          <p>{count} of {Object.keys(regions).length} countries met</p>
          <progress value={count} max={Object.keys(regions).length || 1} />
        </>
      )}
      <select aria-label="Map view" value={country} onChange={(e) => setCountry(e.target.value)}>
        <option value="">World</option>
        {Object.entries(regions).filter(([, c]) => c.states.length)
          .sort((a, b) => a[1].name.localeCompare(b[1].name))
          .map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
      </select>
      {map ? (
        <svg viewBox={map.box} role="img" aria-label="Map of places chatted with">
          {map.paths.map((f) => (
            <path key={f.id} d={f.d} fillRule="evenodd" className={lit.has(f.id) ? 'lit' : ''}
              onClick={() => !country && regions[f.id]?.states.length && setCountry(f.id)}>
              <title>{f.name}</title>
            </path>
          ))}
        </svg>
      ) : <p>Loading map…</p>}
    </section>
  );
}
