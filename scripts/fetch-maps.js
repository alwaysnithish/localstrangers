// Downloads Natural Earth (public domain) shapes and shrinks them for the browser.
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const fs = require('fs');
const path = require('path');
const BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const OUT = path.join(__dirname, '..', 'public', 'maps');

function thin(ring, gap) {
  const out = [];
  for (const [x, y] of ring) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(x - last[0], y - last[1]) >= gap) out.push([+x.toFixed(2), +y.toFixed(2)]);
  }
  return out.length >= 4 ? out : ring.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]);
}

const polys = (g, gap) =>
  !g ? [] : (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((p) => p.map((r) => thin(r, gap)));

async function get(file) {
  console.log('Downloading', file);

  const url = BASE + file;

  const { stdout } = await execFileAsync(
    'curl',
    ['-fsSL', '--retry', '3', '--connect-timeout', '20', url],
    { maxBuffer: 100 * 1024 * 1024 }
  );

  return JSON.parse(stdout);
}

async function main() {
  fs.mkdirSync(path.join(OUT, 'states'), { recursive: true });
  // The "_ind" file draws borders as India officially shows them.
  const countries = await get('ne_10m_admin_0_countries_ind.geojson');
  const regions = {};
  const world = [];
  for (const { properties: p, geometry } of countries.features) {
    const id = p.ISO_A2_EH;
    if (!/^[A-Z]{2}$/.test(id) || id === 'AQ') continue;
    const shape = polys(geometry, 0.25);
    const found = world.find((f) => f.id === id);
    if (found) found.polys.push(...shape);
    else world.push({ id, name: p.NAME, polys: shape });
    regions[id] ||= { name: p.NAME, states: [] };
  }

  const admin1 = await get('ne_10m_admin_1_states_provinces.geojson');
  const byCountry = {};
  for (const { properties: p, geometry } of admin1.features) {
    const id = p.iso_3166_2;
    const cc = p.iso_a2;
    if (!regions[cc] || !/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(id) || !p.name) continue;
    const list = (byCountry[cc] ||= new Map());
    const item = list.get(id) || { id, name: p.name, polys: [] };
    item.polys.push(...polys(geometry, 0.05));
    list.set(id, item);
  }
  for (const [cc, list] of Object.entries(byCountry)) {
    const features = [...list.values()].sort((a, b) => a.name.localeCompare(b.name));
    regions[cc].states = features.map((f) => [f.id, f.name]);
    fs.writeFileSync(path.join(OUT, 'states', `${cc}.json`), JSON.stringify(features));
  }
  fs.writeFileSync(path.join(OUT, 'world.json'), JSON.stringify(world));
  fs.writeFileSync(path.join(OUT, 'regions.json'), JSON.stringify(regions));
  console.log(`Done: ${world.length} countries`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
