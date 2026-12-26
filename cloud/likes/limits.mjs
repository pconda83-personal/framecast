// How much one place on the internet may send in a day (docs/MODERATION.md, Against fakes). No address is ever stored,
// only a mark made from it with a random key. The key is new every day (UTC) and deleted when the day is over; after that
// nobody, the owner included, can tell which network a mark came from.

// What one network may send in a day. Real people stay far below it; an app that is told to wait sends the rest the next day.
export const PER_DAY = { like: 60, unlike: 60, note: 60, report: 5 };
export const NEW_LIKES_PER_VIDEO = 3; // from one network in a day: a household, not a script with many install IDs

const DAY = 86400;
export const now = () => Math.floor(Date.now() / 1000);
export const today = () => new Date().toISOString().slice(0, 10);
// limits.hour is the hour the count began: for these, the day's first.
const dayStart = () => Math.floor(now() / DAY) * 24;

// The part of an address that one person can't easily change: IPv4 without its last number (/24), IPv6 its first three
// groups (/48). One home connection has more IPv6 addresses than anyone could count.
export function network(address) {
  if (!address.includes(':')) return address.split('.').slice(0, 3).join('.');
  const [head, tail = []] = address.split('::').map(part => (part ? part.split(':') : []));
  const groups = [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return groups
    .slice(0, 3)
    .map(g => parseInt(g, 16).toString(16))
    .join(':');
}

// Today's random key, made by the day's first request.
async function dayKey(env) {
  const [, found] = await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO day_keys (day, key) VALUES (?, ?)').bind(today(), crypto.randomUUID()),
    env.DB.prepare('SELECT key FROM day_keys WHERE day = ?').bind(today()),
  ]);
  return found.results[0].key;
}

// The sender's marks: a function from what is counted ('like', 'report:' + a video's key) to this network's mark for it today.
// Each thing has its own mark, so they can't be put together into what one network did.
export async function marksOf(req, env) {
  const text = new TextEncoder();
  const secret = await crypto.subtle.importKey(
    'raw',
    text.encode((env.SALT || 'framecast') + (await dayKey(env))),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const from = network(req.headers.get('CF-Connecting-IP') || '');
  return async about => {
    const bytes = await crypto.subtle.sign('HMAC', secret, text.encode(about + '\n' + from));
    return [...new Uint8Array(bytes, 0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
  };
}

// Counts one more under this mark; true if it already had its most today. Then nothing is written, so someone who keeps
// sending can't use up the free plan's daily writes.
export async function overLimit(env, mark, most) {
  const counted = await env.DB.prepare(
    'INSERT INTO limits (who, hour, sent) VALUES (?1, ?2, 1) ON CONFLICT (who, hour) DO UPDATE SET sent = sent + 1 WHERE sent < ?3 RETURNING sent',
  )
    .bind(mark, dayStart(), most)
    .first();
  return !counted;
}

// Every hour (wrangler.toml): forgets the counts and the keys of days that are over.
export const forgetOldDays = env =>
  env.DB.batch([
    env.DB.prepare('DELETE FROM limits WHERE hour < ?').bind(dayStart()),
    env.DB.prepare('DELETE FROM day_keys WHERE day < ?').bind(today()),
  ]);
