// POST: şifreyle giriş. DELETE: çıkış.
const oturum = require('./_oturum');

module.exports = async (req, res) => {
  if (!oturum.sameSite(req)) return oturum.reply(res, 403, { hata: 'İstek bu siteden gelmiyor.' });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', oturum.close());
    return oturum.reply(res, 200, { tamam: true });
  }
  if (req.method !== 'POST') return oturum.reply(res, 405, { hata: 'Geçersiz istek.' });
  if (!oturum.ready()) return oturum.reply(res, 503, { hata: 'Panel şifresi Vercel ayarlarında tanımlı değil.' });
  const given = req.body && req.body.sifre;
  if (typeof given !== 'string' || given.length > 200 || !oturum.correct(given)) {
    await new Promise(r => setTimeout(r, 1000));
    return oturum.reply(res, 401, { hata: 'Şifre yanlış.' });
  }
  res.setHeader('Set-Cookie', oturum.open());
  oturum.reply(res, 200, { tamam: true });
};
