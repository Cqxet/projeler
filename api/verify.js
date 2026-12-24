// POST /api/verify
// Paper/Velocity Minecraft güvenlik eklentisi için tek kullanımlık 5 dakikalık Session Token'ı doğrular.
const crypto = require('crypto');
const oturum = require('./_oturum');
const auth = require('./_auth');

function checkServerKey(req) {
  const required = auth.env('VERIFY_API_KEY');
  if (!required) return true;
  const header = String(req.headers['x-kurkins-key'] || '').trim();
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const given = header || bearer;
  const a = Buffer.from(given, 'utf8');
  const b = Buffer.from(required, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return oturum.reply(res, 405, { valid: false, error: 'Yalnızca POST desteklenir.' });
  }
  if (!checkServerKey(req)) {
    return oturum.reply(res, 403, { valid: false, error: 'Yetkisiz oyun sunucusu isteği.' });
  }

  const body = auth.parseBody(req);
  const token = String(body.token || '').trim();
  const username = body.username ? String(body.username).trim() : '';

  if (!token) {
    return oturum.reply(res, 400, { valid: false, error: 'Token eksik.' });
  }

  try {
    const result = await auth.verifyToken(token, username || undefined);
    if (!result.valid) {
      return oturum.reply(res, 401, result);
    }
    return oturum.reply(res, 200, result);
  } catch (e) {
    console.error('verify error:', e.message);
    return oturum.reply(res, 500, { valid: false, error: 'Doğrulama sırasında hata oluştu.' });
  }
};
