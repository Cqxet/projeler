// POST /api/login
// Kurkins Launcher için kullanıcı adı + şifre doğrular ve tek kullanımlık 5 dakikalık Session Token döner.
const oturum = require('./_oturum');
const auth = require('./_auth');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return oturum.reply(res, 405, { success: false, error: 'Yalnızca POST desteklenir.' });
  }
  if (!auth.hasSecret()) {
    return oturum.reply(res, 503, { success: false, error: 'Sunucu kimlik anahtarı (ADMIN_PASSWORD) tanımlı değil.' });
  }

  const body = auth.parseBody(req);
  const username = String(body.username || body.ad || '').trim();
  const password = String(body.password || body.sifre || '');

  if (!username || !password) {
    return oturum.reply(res, 400, { success: false, error: 'Kullanıcı adı ve şifre gerekli.' });
  }
  if (!auth.validUsername(username)) {
    return oturum.reply(res, 400, {
      success: false,
      error: 'Kullanıcı adı 3-16 karakter olmalı (harf, rakam ve alt çizgi).',
    });
  }

  try {
    const user = await auth.authenticate(username, password);
    if (!user) {
      await new Promise(r => setTimeout(r, 600));
      return oturum.reply(res, 401, { success: false, error: 'Kullanıcı adı veya şifre hatalı.' });
    }

    const issued = auth.issueToken(user.username, user.rank);
    const response = {
      success: true,
      token: issued.token,
      username: user.username,
      rank: user.rank,
      expiresIn: issued.expiresIn,
    };
    const serverAddress = auth.env('MC_SERVER');
    const mcVersion = auth.env('MC_VERSION');
    if (serverAddress) response.serverAddress = serverAddress;
    if (mcVersion) response.mcVersion = mcVersion;
    // /launcher altındaki şifreli güncellemeyi yalnızca giriş yapan açabilsin.
    const launcherKey = auth.env('LAUNCHER_KEY');
    if (/^[0-9a-f]{64}$/i.test(launcherKey)) response.launcherKey = launcherKey;

    return oturum.reply(res, 200, response);
  } catch (e) {
    console.error('login error:', e.message);
    return oturum.reply(res, 500, { success: false, error: 'Giriş sırasında sunucu hatası oluştu.' });
  }
};
