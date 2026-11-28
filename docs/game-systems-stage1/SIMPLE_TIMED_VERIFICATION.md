# Süreli öğrenme: doğrulama sınırları

İzole geliştirme çalışması; canlı Supabase bağlantısı/seed/deploy yoktur. Başlangıç `62fe3a3`, eski17 migration korunur. Bu belge hosted kabul veya canlı aktivasyon onayı değildir.

|Kontrol|Sonuç / kapsam|
|---|---|
|`npm test`|111 kaynak testi (108 eski +3 yeni); eski migration hash'leri, kapalı adapter ve istemci yetki sahteciliği dahil|
|`npm run test:ui`|Mevcut React UI regresyonu başarılı|
|`npm run test:learning-ui`|Önceki12 modül/24 senaryonun yalıtılmış UI testi başarılı; yeni oynanışa taşınmadı|
|`npm run test:timed-ui`|TypeScript ve gerçek bileşen SSR başarılı: öğrenildi/seviye0, süre, verim, kitap kapanışı, sınırlı günlük|
|`npm run build`|Başarılı; [üretim dosyalarının tamamı başlangıç main ile byte-identical](../design/timed-learning/production-build-comparison.json); prototip üretim girişinden import edilmez|
|`test:sql`, `test:v02`, `test:rbac`, `test:advanced`|Mevcut disposable PostgreSQL paketleri başarılı|
|`test:a1`, `test:a1-player`, `test:a1-npc`, `test:a2`, `test:a2-npc`|Mevcut actor/NPC/katalog bütünlüğü başarılı|
|`test:learning`, `test:xp`, `test:xp-level`|Mevcut öğrenme ve eski XP/başarı testleri başarılı|
|`test:xp-deferred`|38 grup:33 eski +2 önceki trusted-upgrade +3 yeni timed-upgrade; populated geçmiş korunur|
|`test:learning-server`|22 sentetik SQL kimlikli eski değerlendirme grubu başarılı|
|`npm run test:timed`|17 yeni PostgreSQL grubu başarılı; aşağıdaki sınırlar dahil|
|`npm run test:timed-auth`|12 eski +6 yeni **gerçek disposable GoTrue Auth HTTP** grubu başarılı|
|`npm run test:timed-browser`|Gerçek Chromium;320/390/768/1440, açık/koyu;20 boş olmayan PNG, uzak istek ve JS hatası yok|
|`python3 tools/check-learning-preview.py --verify-only`|Eski d/1 öğrenme önizlemesinde40 Chromium görünümü başarılı; eski görseller üzerine yazılmaz|
|Python araştırma testleri|70 eski çevrimdışı denge testi başarılı; bunlar yeni modelin üretim politikası değildir|
|PNG kanıt kontrol testleri|6 piksel/boş ekran testinin tamamı başarılı|
|`npm run test:db`|**ENGELLİ:** `work/local-status.json` yok; tam yerel Supabase/PostgREST/Realtime stack'i hazır değil. Canlıya yönlendirilmedi|

## Yeni17 PostgreSQL grubu

1.18. migration rollback/commit veri koruması ve runtime kapalı varsayılanı.
2.30 OP tek satın alma; tekrar satın alma/istekte ikinci ücret veya hak yok.
3.Tek aktif faaliyet;2 saat dolmadan XP yok, çevrimdışı dönüşte atomik sonuç.
4.Aynı gün8/2/1;üç okuma; tekrarlı sonuçlandırmada ikinci XP/günlük yok.
5.Komşuya sınırlı günlük; cüzdan/Auth/XP kayıtları projeksiyonda yok.
6.Ücret/faaliyet rollback'i ve tekrar güvenli komutlar.
7.Tamamlanma gününde İstanbul verimi; UTC21:00 Türkiye gün/hafta değişimi.
8.İki bağlantı, aynı ve farklı isteklerle yarış; tek faaliyet/ücret/sonuç.
9.XP ile seviye3, eksik okumalı kitabın kilitlenmesi; zorunlu eski modül yok.
10.Aynı gün üç uygulama30/10/4 ve bağımsız dersler; eski70 XP/2 uygulama kotası uygulanmaz.
11.Ban, üyelik ve session/expiry kontrolleri; gecikmiş ödül silinmez.
12.Normal API/service_role/capability doğrudan XP/aktivasyon/yazma yapamaz; RLS ve immutable koruma.
13.Bilinmeyen/ayrılmış/başka apartmandaki profil için bilgi sızdırmayan boş durum.
14.Seviye4–10 ve3.540 XP eşiği; tek makbuz/geçmiş/XP uzlaşması; `ensure_player_actor` sıfırlamaz.
15.Aynı owner transaction'ında iki sonuçlandırma; rollback tüm XP/ücret/günlüğü geri alır.
16.Eski oyun satırları/cron ve meslek/ek iş alanları hash/değer karşılaştırmasıyla korunur.
17.Runtime kapatılınca tüm yeni yollar kapalı; eski XP runtime'ları da kapalı kalır.

Populated-upgrade ayrıca eski140 XP seviye geçişlerini, ödenmiş makbuzları, dünya/NPC kayıtlarını ve politikaları karşılaştırır; eski pending ödüllerde opt-in'in kapanmasını ve ilerlemiş eski karaktere yeni XP'nin yalnız son ek olarak bağlanmasını doğrular. Snapshot karşılaştırmasında yeni politika satırı hariç tutulur; eski politika satırları ayrı birebir JSON karşılaştırılır.

## Gerçek Auth ile sentetik testin farkı

`test:timed-auth` mevcut Docker runner'ını yeniden kullanır. Kendi geçici GoTrue+PostgreSQL konteynerlerini loopback59991/55434 üzerinde, rastgele test kimlik bilgileriyle oluşturur ve yalnız kendi kaynaklarını temizler. İki yeni gerçek test hesabı, ikinci cihaz oturumu, doğrulanmış kullanıcı, sahte gövde, yanlış imza/issuer/süresi dolmuş token, üyelik kaybı, oyun banı, gerçek Auth logout sırasında SQL kilidi ve yeni session ile ilerlemenin korunması test edilir.

UI laboratuvarının kimliği sentetiktir. SQL paketleri de Auth kayıtlarını taklit eder. Bunlar gerçek GoTrue testi yerine sunulmaz. GoTrue testi de hosted Supabase, gerçek oyuncu, MFA, Realtime, Edge deploy, PostgREST veya üretim tarayıcısı kabulü değildir.

## Tekrar üretim ve CI

```sh
npm test
npm run test:ui
npm run test:learning-ui
npm run test:timed-ui
npm run build
# Sabit55432 disposable PG hazırken; XP paketleri sırayla:
npm run test:sql
npm run test:v02
npm run test:rbac
npm run test:advanced
npm run test:a1
npm run test:a1-player
npm run test:a1-npc
npm run test:a2
npm run test:a2-npc
npm run test:learning
npm run test:xp
npm run test:xp-level
npm run test:xp-deferred
npm run test:learning-server
npm run test:timed
npm run test:timed-auth
python3 -m unittest discover -s analysis/xp-balance -p 'test_*.py'
python3 -m unittest discover -s tests -p 'test_screenshot_evidence.py'
# Ayrı terminalde preview:timed; sonra:
npm run test:timed-browser
```

CI mevcut database/build işlerine yalnız timed SQL/UI ve mevcut Auth runner'ının `--timed` kapsamını ekler. Yayın koşulları değişmez; PR'de Pages deploy yapılmaz. Chromium kanıtları yerel bulut ortamında alınmıştır; CI'da otomatik browser job eklenmemiştir.

## Kalan kabul / risk

- Canlı model geçişi, eski unpaid haklar için kullanıcı kararı ve yedekli ileri telafi planı gerektirir.
- Gerçek üretim sunucusu, gerçek öğretmen/üniversite ve kullanıcıya açma yoktur. Mevcut profil/Dairem entegrasyonu yalnız ayrık önizlemede incelenir.
- Kitap/özel ders fiyatları ve ilerleme hızı prototip değerleridir. Level10'da XP korunur, yeni seviye/bonus yoktur; uzun dönem davranışı tekrar değerlendirilmeli.
- Aktif faaliyet iptal/iadesi, eski günlük sayfalaması ve ölçekli kilit optimizasyonu bu prototipte yoktur.
- Tam Supabase Realtime/MFA kabulü ve fiziksel cihaz UX testi ayrıca gereklidir; başarılı sayılmamıştır.
