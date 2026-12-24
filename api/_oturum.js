// Şifre denetimi ve imzalı oturum çerezi.
const crypto = require('crypto');

const COOKIE = '__Host-kurkins';
const HOURS = 12;
const password = () => process.env.ADMIN_PASSWORD || '';
const stretch = text => crypto.scryptSync(String(text), 'kurkins-panel', 32);

let cached;
function key() {
  if (!cached || cached.from !== password()) cached = { from: password(), value: stretch(password()) };
  return cached.value;
}
const sign = text => crypto.createHmac('sha256', key()).update('oturum:' + text).digest('hex');
const same = (a, b) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const cookie = (value, seconds) => `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`;

exports.ready = () => password() !== '';
exports.correct = given => crypto.timingSafeEqual(stretch(given), key());
exports.open = () => {
  const until = String(Date.now() + HOURS * 3600e3);
  return cookie(`${until}.${sign(until)}`, HOURS * 3600);
};
exports.close = () => cookie('', 0);
exports.valid = req => {
  if (!password()) return false;
  const found = String(req.headers.cookie || '').split(/; */).find(c => c.startsWith(COOKIE + '='));
  const [until, mark] = (found || '').slice(COOKIE.length + 1).split('.');
  return /^\d+$/.test(until || '') && same(mark || '', sign(until)) && Number(until) > Date.now();
};
/** Başka bir sitenin tarayıcı üzerinden istek yollamasını engeller. */
exports.sameSite = req => {
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
};
exports.reply = (res, status, value) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(value));
};
