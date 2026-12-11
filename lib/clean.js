// A first line of defence for public rooms. Add your own words, comma separated, in BLOCKED_WORDS.
const SLURS = /\b(n[i1!]+gg+(a|er|ah)[sz]?|f[a4]gg+[o0]ts?)\b/i;

function isAbusive(text) {
  const extra = (process.env.BLOCKED_WORDS || '').toLowerCase().split(',').map((w) => w.trim()).filter(Boolean);
  const lower = text.toLowerCase();
  return SLURS.test(lower) || extra.some((w) => lower.includes(w));
}

module.exports = { isAbusive };
