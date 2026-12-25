# cqxet.site: Kurkins Paneli & Kapalı Devre Auth API

Site admin girişi için şifre sorar; doğru şifreyle yönetim paneli açılır. Aynı zamanda Kurkins Launcher ve Minecraft sunucusu için kapalı devre kimlik doğrulama uç noktalarını barındırır.

## Auth API Uç Noktaları

| Uç Nokta | Yöntem | Ne Yapar |
|---|---|---|
| `/api/login` | `POST` | `{ username, password }` alır, tek kullanımlık 5 dakikalık imzalı `token`, `username`, `rank` döner. |
| `/api/verify` | `POST` | `{ token, username }` alır, token imzasını/süresini/tek-kullanımlılığını doğrular ve `{ valid, username, rank }` döner. |
| `/api/hesaplar` | `GET`/`POST` | Yalnızca admin oturumuyla oyuncu giriş şifresi üretir, KV bağlıysa hesap ekler/siler ve canlı token testi yapar. |

## Vercel Ortam Değişkenleri

| Değişken | Gerekli mi | Ne |
|---|---|---|
| `ADMIN_PASSWORD` | Evet | Admin panel şifresi ve `cqxet` admin Launcher şifresi. Değişince açık oturumlar ve türetilmiş oyuncu şifreleri yenilenir. |
| `ADMIN_USERNAME` | Hayır | Admin Launcher kullanıcı adı (varsayılan: `cqxet`). |
| `AUTH_SECRET` | Hayır | Token/şifre imzalama anahtarı (boşsa `ADMIN_PASSWORD`'dan türetilir). |
| `VERIFY_API_KEY` | Hayır | Tanımlanırsa `/api/verify` isteğinde `X-Kurkins-Key` veya `Authorization: Bearer` ister. |
| `MC_SERVER` | Hayır | Tanımlanırsa `/api/login` yanıtında Launcher'a varsayılan Minecraft sunucu adresini iletir. |
| `MC_VERSION` | Hayır | Tanımlanırsa `/api/login` yanıtında Launcher'a Minecraft sürümünü iletir. |
| `LAUNCHER_KEY` | Güncelleme için evet | `/launcher` altındaki şifreli launcher güncellemesini açan 64 haneli anahtar; yalnızca girişi doğrulanan oyuncuya gönderilir. |
| `KURKINS_USERS` | Hayır | Hızlı sabit kullanıcı listesi: `ad1:sifre1:VIP,ad2:sifre2:OYUNCU` |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Hayır | Vercel KV / Upstash Redis bağlanırsa panelden kalıcı özel şifreli hesap ekleme ve global tek-kullanım token saklama açılır. |
| `KURKINS_KOPRU` / `KURKINS_ANAHTAR` | Hayır | Opsiyonel Kurkins hesap sunucusu köprü ayarları. |

`public/the-long-static` bu siteye ait değil; thelongstatic.vercel.app onu yayınlar.
Eski projeler sayfası `eski-projeler-sayfasi` etiketinde duruyor.
