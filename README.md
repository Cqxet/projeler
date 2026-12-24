# cqxet.site: Kurkins paneli

Site şifre sorar, doğru şifreyle panel açılır. Vercel ayarları (depoya yazılmaz):

| Değişken | Ne |
|---|---|
| `ADMIN_PASSWORD` | Panel şifresi. Değişince açık oturumlar da kapanır. |
| `KURKINS_KOPRU` | Hesap sunucusunun köprü adresi, `https://` ile |
| `KURKINS_ANAHTAR` | `panel.key` dosyasının içi |

Son ikisi boşken panel "hesap sunucusu bağlı değil" der ve işlemler kapalı kalır.

`public/the-long-static` bu siteye ait değil; thelongstatic.vercel.app onu yayınlar.
Eski projeler sayfası `eski-projeler-sayfasi` etiketinde duruyor.
