// Kurkins Kapalı Devre Kimlik Doğrulama çekirdeği (sıfır dış bağımlılık, Vercel uyumlu).
// - 5 dakikalık HMAC-SHA256 imzalı tek kullanımlık Session Token üretir ve doğrular.
// - İsteğe bağlı Upstash/Vercel KV Redis varsa kalıcı hesap & global tek-kullanım jti saklar.
// - Veritabanı kurulmadan da ADMIN_PASSWORD + panelden üretilen HMAC oyuncu şifreleri
//   veya KURKINS_USERS ortam değişkeniyle anında güvenle çalışır.
const crypto = require('crypto');

const TOKEN_TTL_MS = 5 * 60 * 1000; // 5 dakika
const VALID_RANKS = ['OYUNCU', 'VIP', 'MVP', 'MOD', 'ADMIN'];
const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

/** Bellek içi tek kullanımlık jti önbelleği (sıcak lambda örnekleri için). */
const usedJti = new Map();

function env(name) {
  return String(process.env[name] || '').trim();
}

function secretSource() {
  return env('AUTH_SECRET') || env('ADMIN_PASSWORD') || '';
}

let cachedKey;
function signingKey() {
  const src = secretSource();
  if (!src) return null;
  if (!cachedKey || cachedKey.src !== src) {
    cachedKey = { src, value: crypto.scryptSync(src, 'kurkins-auth-v1', 32) };
  }
  return cachedKey.value;
}

function safeEqualStr(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function normalizeRank(rank) {
  const r = String(rank || 'OYUNCU').trim().toUpperCase();
  return VALID_RANKS.includes(r) ? r : 'OYUNCU';
}

function validUsername(name) {
  return typeof name === 'string' && USERNAME_RE.test(name.trim());
}

/**
 * Veritabanı olmadan da her sunucuda deterministik doğrulanan güvenli oyuncu şifresi.
 * Panelden yalnızca admin üretebilir; kimse tahmin edemez.
 */
function derivePlayerPassword(username, rank) {
  const key = signingKey();
  if (!key) throw new Error('ADMIN_PASSWORD veya AUTH_SECRET tanımlı değil.');
  const u = String(username).trim().toLowerCase();
  const r = normalizeRank(rank);
  const raw = crypto.createHmac('sha256', key).update(`oyuncu-sifre:${u}:${r}`).digest('hex').toUpperCase();
  return `KRK-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

// ---- İsteğe bağlı Upstash / Vercel KV REST istemcisi ----
function kvConfig() {
  const url = env('KV_REST_API_URL') || env('UPSTASH_REDIS_REST_URL');
  const token = env('KV_REST_API_TOKEN') || env('UPSTASH_REDIS_REST_TOKEN');
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

async function kvCommand(...args) {
  const cfg = kvConfig();
  if (!cfg) return null;
  const r = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw new Error(`KV hatası (HTTP ${r.status})`);
  const data = await r.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasswordHash(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return safeEqualStr(calc, hash);
}

// ---- KV Kullanıcı CRUD ----
async function kvGetUser(username) {
  const raw = await kvCommand('HGET', 'kurkins:users', username.toLowerCase());
  return raw ? JSON.parse(raw) : null;
}

async function kvListUsers() {
  const arr = await kvCommand('HVALS', 'kurkins:users');
  if (!Array.isArray(arr)) return [];
  return arr
    .map(raw => {
      try {
        const u = JSON.parse(raw);
        return { username: u.username, rank: u.rank, createdAt: u.createdAt || 0 };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.username.localeCompare(b.username));
}

async function kvSaveUser(username, password, rank) {
  const clean = username.trim();
  const record = {
    username: clean,
    rank: normalizeRank(rank),
    hash: hashPassword(password),
    createdAt: Math.floor(Date.now() / 1000),
  };
  await kvCommand('HSET', 'kurkins:users', clean.toLowerCase(), JSON.stringify(record));
  return { username: record.username, rank: record.rank, createdAt: record.createdAt };
}

async function kvDeleteUser(username) {
  await kvCommand('HDEL', 'kurkins:users', username.trim().toLowerCase());
}

/** `KURKINS_USERS` ortam değişkeni biçimi: `ad:sifre:RUTBE,ad2:sifre2:VIP` */
function parseEnvUsers() {
  const raw = env('KURKINS_USERS');
  if (!raw) return new Map();
  const map = new Map();
  for (const part of raw.split(',')) {
    const pieces = part.trim().split(':');
    if (pieces.length < 2) continue;
    const username = pieces[0].trim();
    const password = pieces[1];
    const rank = normalizeRank(pieces[2] || 'OYUNCU');
    if (validUsername(username) && password) {
      map.set(username.toLowerCase(), { username, password, rank });
    }
  }
  return map;
}

/**
 * Kullanıcı adı + şifreyi doğrular.
 * Sırasıyla: KV/Redis -> KURKINS_USERS -> Admin hesabı -> Panelden üretilen HMAC oyuncu şifresi.
 */
async function authenticate(username, password) {
  const clean = String(username || '').trim();
  const pass = String(password || '');
  if (!validUsername(clean) || !pass || pass.length > 200) return null;

  // 1. Kalıcı KV / Redis veritabanı (bağlıysa)
  if (kvConfig()) {
    const u = await kvGetUser(clean);
    if (u) {
      return verifyPasswordHash(pass, u.hash) ? { username: u.username, rank: normalizeRank(u.rank) } : null;
    }
  }

  // 2. KURKINS_USERS ortam değişkeni (tanımlıysa)
  const envUsers = parseEnvUsers();
  const foundEnv = envUsers.get(clean.toLowerCase());
  if (foundEnv) {
    return safeEqualStr(pass, foundEnv.password) ? { username: foundEnv.username, rank: foundEnv.rank } : null;
  }

  // 3. Admin hesabı (cqxet / ADMIN_USERNAME + ADMIN_PASSWORD)
  const adminName = (env('ADMIN_USERNAME') || 'cqxet').toLowerCase();
  const adminPass = env('ADMIN_PASSWORD');
  if (adminPass && clean.toLowerCase() === adminName && safeEqualStr(pass, adminPass)) {
    return { username: clean, rank: 'ADMIN' };
  }

  // 4. Panelden üretilen deterministik HMAC oyuncu şifresi (tüm rütbeler kontrol edilir)
  if (signingKey()) {
    for (const rank of VALID_RANKS) {
      const expected = derivePlayerPassword(clean, rank);
      if (safeEqualStr(pass.trim().toUpperCase(), expected)) {
        return { username: clean, rank };
      }
    }
  }

  return null;
}

// ---- 5 Dakikalık İmzalı Tek Kullanımlık Session Token ----
function issueToken(username, rank) {
  const key = signingKey();
  if (!key) throw new Error('Sunucu gizli anahtarı (ADMIN_PASSWORD / AUTH_SECRET) tanımlı değil.');
  const now = Date.now();
  const payload = {
    u: username,
    r: normalizeRank(rank),
    iat: now,
    exp: now + TOKEN_TTL_MS,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresIn: Math.floor(TOKEN_TTL_MS / 1000),
    expiresAt: payload.exp,
    jti: payload.jti,
  };
}

function pruneUsed() {
  const now = Date.now();
  for (const [jti, exp] of usedJti) {
    if (exp < now) usedJti.delete(jti);
  }
}

async function consumeJti(jti, ttlSec) {
  pruneUsed();
  if (kvConfig()) {
    // Atomik SET NX EX: yalnızca ilk çağrıda "OK" döner.
    const res = await kvCommand('SET', `kurkins:jti:${jti}`, '1', 'NX', 'EX', String(Math.max(30, ttlSec)));
    return res === 'OK';
  }
  if (usedJti.has(jti)) return false;
  usedJti.set(jti, Date.now() + ttlSec * 1000);
  return true;
}

async function verifyToken(token, expectedUsername) {
  const key = signingKey();
  if (!key) return { valid: false, error: 'Sunucu doğrulama anahtarı yapılandırılmamış.' };
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2) return { valid: false, error: 'Geçersiz token biçimi.' };
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  if (!safeEqualStr(sig, expectedSig)) return { valid: false, error: 'Token imzası geçersiz.' };

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, error: 'Token içeriği okunamadı.' };
  }

  if (!payload || typeof payload.u !== 'string' || typeof payload.exp !== 'number' || typeof payload.jti !== 'string') {
    return { valid: false, error: 'Token alanları eksik.' };
  }
  if (Date.now() > payload.exp) {
    return { valid: false, error: 'Token süresi dolmuş (5 dakika).' };
  }
  if (expectedUsername && payload.u.toLowerCase() !== String(expectedUsername).trim().toLowerCase()) {
    return { valid: false, error: 'Token bu kullanıcı adına ait değil.' };
  }

  const remainingSec = Math.ceil((payload.exp - Date.now()) / 1000) + 30;
  const fresh = await consumeJti(payload.jti, remainingSec);
  if (!fresh) {
    return { valid: false, error: 'Bu tek kullanımlık token daha önce kullanılmış.' };
  }

  return {
    valid: true,
    username: payload.u,
    rank: normalizeRank(payload.r),
    jti: payload.jti,
    expiresAt: payload.exp,
  };
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

module.exports = {
  VALID_RANKS,
  env,
  hasKv: () => Boolean(kvConfig()),
  hasSecret: () => Boolean(signingKey()),
  validUsername,
  normalizeRank,
  derivePlayerPassword,
  authenticate,
  issueToken,
  verifyToken,
  kvListUsers,
  kvSaveUser,
  kvDeleteUser,
  parseBody,
};
