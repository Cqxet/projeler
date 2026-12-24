// Admin panelinden kapalı devre hesap / oyuncu şifresi yönetimi ve canlı token testi.
const oturum = require('./_oturum');
const auth = require('./_auth');

module.exports = async (req, res) => {
  if (!oturum.valid(req)) return oturum.reply(res, 401, { hata: 'Oturum kapandı, yeniden gir.' });

  if (req.method === 'GET') {
    try {
      const kv = auth.hasKv();
      const users = kv ? await auth.kvListUsers() : [];
      return oturum.reply(res, 200, {
        hazir: auth.hasSecret(),
        depolama: kv ? 'kv' : 'imzali',
        adminKullanici: auth.env('ADMIN_USERNAME') || 'cqxet',
        mcSunucu: auth.env('MC_SERVER') || '',
        mcSurum: auth.env('MC_VERSION') || '',
        rutbeler: auth.VALID_RANKS,
        kullanicilar: users,
      });
    } catch (e) {
      return oturum.reply(res, 500, { hata: 'Hesap bilgileri okunamadı: ' + e.message });
    }
  }

  if (req.method !== 'POST' || !oturum.sameSite(req)) {
    return oturum.reply(res, 403, { hata: 'Geçersiz istek.' });
  }

  const body = auth.parseBody(req);
  const islem = String(body.islem || '');

  try {
    if (islem === 'sifre_uret') {
      const username = String(body.username || '').trim();
      const rank = auth.normalizeRank(body.rank);
      if (!auth.validUsername(username)) {
        return oturum.reply(res, 400, { hata: 'Kullanıcı adı 3-16 karakter (harf, rakam, _) olmalı.' });
      }
      const password = auth.derivePlayerPassword(username, rank);
      return oturum.reply(res, 200, { username, rank, password });
    }

    if (islem === 'olustur') {
      if (!auth.hasKv()) {
        return oturum.reply(res, 400, { hata: 'Özel şifreyle hesap kaydı için Vercel KV / Upstash Redis bağlı olmalıdır.' });
      }
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const rank = auth.normalizeRank(body.rank);
      if (!auth.validUsername(username)) {
        return oturum.reply(res, 400, { hata: 'Kullanıcı adı 3-16 karakter (harf, rakam, _) olmalı.' });
      }
      if (password.length < 4 || password.length > 200) {
        return oturum.reply(res, 400, { hata: 'Şifre en az 4 karakter olmalı.' });
      }
      const saved = await auth.kvSaveUser(username, password, rank);
      return oturum.reply(res, 200, { kullanici: saved });
    }

    if (islem === 'sil') {
      if (!auth.hasKv()) return oturum.reply(res, 400, { hata: 'KV depolama bağlı değil.' });
      const username = String(body.username || '').trim();
      if (!auth.validUsername(username)) return oturum.reply(res, 400, { hata: 'Geçersiz kullanıcı adı.' });
      await auth.kvDeleteUser(username);
      return oturum.reply(res, 200, { tamam: true });
    }

    if (islem === 'test_token') {
      const username = String(body.username || auth.env('ADMIN_USERNAME') || 'cqxet').trim();
      const rank = auth.normalizeRank(body.rank || 'ADMIN');
      if (!auth.validUsername(username)) return oturum.reply(res, 400, { hata: 'Geçersiz kullanıcı adı.' });
      const issued = auth.issueToken(username, rank);
      const verified = await auth.verifyToken(issued.token, username);
      return oturum.reply(res, 200, { issued, verified });
    }

    return oturum.reply(res, 400, { hata: 'Bilinmeyen işlem.' });
  } catch (e) {
    return oturum.reply(res, 500, { hata: e.message });
  }
};
