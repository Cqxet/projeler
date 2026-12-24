// Panelin isteklerini imzalayıp hesap sunucusuna iletir; anahtar tarayıcıya gitmez.
const crypto = require('crypto');
const oturum = require('./_oturum');

const env = name => String(process.env[name] || '').trim();
const sign = (key, ...parts) => crypto.createHmac('sha256', key).update(parts.join('\n')).digest('hex');
class Refused extends Error {}

async function kurkins(path, data) {
  const key = env('KURKINS_ANAHTAR');
  const body = JSON.stringify(data);
  const time = String(Math.floor(Date.now() / 1000));
  const signature = sign(key, time, path, body);
  const r = await fetch(env('KURKINS_KOPRU').replace(/\/+$/, '') + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Kurkins-Zaman': time, 'X-Kurkins-Imza': signature },
    body,
    signal: AbortSignal.timeout(8000),
  });
  const text = await r.text();
  if (r.status === 401) throw new Error('Anahtar yanlış veya saatler farklı.');
  const expected = Buffer.from(sign(key, signature, r.status, text));
  const given = Buffer.from(r.headers.get('x-kurkins-imza') || '');
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) throw new Error('Yanıtın imzası tutmuyor.');
  const value = JSON.parse(text);
  if (!r.ok) throw Object.assign(new Refused(value.hata), { status: r.status });
  return value;
}

const text = v => String(v || '').trim().slice(0, 100);
const jobs = {
  // Olmayan bir siparişi sormak hiçbir şeyi değiştirmez; 404 gelmesi bağlantının çalıştığını gösterir.
  async durum() {
    try { await kurkins('/site/iade', { siparis: 'panel-baglanti-denemesi' }); }
    catch (e) { if (!(e instanceof Refused) || e.status !== 404) throw e; }
    return { bagli: true };
  },
  rutbe: b => kurkins('/site/rutbe', { siparis: text(b.siparis), oyuncu: text(b.oyuncu), rutbe: 'vip', gun: Number(b.gun) }),
  iade: b => kurkins('/site/iade', { siparis: text(b.siparis) }),
};

module.exports = async (req, res) => {
  if (!oturum.valid(req)) return oturum.reply(res, 401, { hata: 'Oturum kapandı, yeniden gir.' });
  if (req.method !== 'POST' || !oturum.sameSite(req)) return oturum.reply(res, 403, { hata: 'Geçersiz istek.' });
  const body = req.body || {};
  const job = Object.hasOwn(jobs, body.islem) && jobs[body.islem];
  if (!job) return oturum.reply(res, 400, { hata: 'Geçersiz işlem.' });
  const address = env('KURKINS_KOPRU');
  if (!address || !env('KURKINS_ANAHTAR')) return oturum.reply(res, 200, { bagli: false });
  if (!/^https:\/\//.test(address) && !/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(address))
    return oturum.reply(res, 503, { hata: 'KURKINS_KOPRU https:// ile başlamalı.' });
  if (body.islem === 'rutbe' && !(Number.isInteger(Number(body.gun)) && Number(body.gun) >= 0 && text(body.gun)))
    return oturum.reply(res, 400, { hata: 'Gün sayısı geçersiz.' });
  try { oturum.reply(res, 200, await job(body)); }
  catch (e) {
    if (e instanceof Refused) return oturum.reply(res, e.status, { hata: e.message });
    console.error('kopru', body.islem, e.message);
    oturum.reply(res, 502, { hata: 'Hesap sunucusuna ulaşılamadı: ' + (e.name === 'TimeoutError' ? 'yanıt vermedi.' : e.message) });
  }
};
