# APARTMAN geliştirme kuralları

- React + TypeScript + Vite ve Supabase kullan. Türkçe, mobil öncelikli, erişilebilir dört bölüm sınırını koru.
- v0.2 kapsamı: mevcut tek Çınar Apartmanı, davetiye/sohbet/oylama temeli üzerine kişisel cüzdan, üç eşit maaşlı meslek, ek iş, aidat, işletme giderleri, yönetici seçimleri ve oylamalı teklifler. Ticaret, para transferi veya çoklu apartman ekleme.
- Kritik işlemler PostgreSQL RPC ile doğrulanır. İstemci rolüne, maliyete, kullanıcı kimliğine veya oylama sonucuna güvenme.
- Her tabloda RLS, en az yetki ve açık GRANT kullan. SECURITY DEFINER yalnızca private şemasında, boş search_path ve açık yetki kontrolüyle kullanılabilir. Internal çözümleme işlevlerini authenticated/anon rollerine açma.
- Üyelik ve kasa işlemlerinde önce apartman, sonra davetiye/oylama satırını kilitle. Kilit sırasını koru. Aynı oylamadan yalnızca bir kasa hareketi üret.
- Servis anahtarı, parola ve erişim tokenını istemciye, kaynak koduna, loga veya GitHub'a koyma. Yalnızca publishable anahtar istemcide kullanılabilir.
- Ücretli kaynak oluşturma. Başka repository veya Supabase projelerine dokunma. Mevcut veriyi izinsiz silme.
- Migration oluşturmadan CLI --help komutunu oku ve `supabase migration new` kullan. Uzak uygulama öncesi hedef proje, mevcut tablolar ve migration SQL dosyalarını kontrol et.
- Canlı projede test için kullanıcı/veri silme veya zamanı değiştirme. Entegrasyon testleri yalnızca özel disposable yerel Supabase üzerinde çalışır.
- Yeni özellikler mümkün olduğunca ayrı branch ve PR üzerinden gelsin. Kilit dosyasını koru, bağımlılık sürümlerini sabitle, gereksiz paket ekleme.
- Her aşamanın sonunda `npm test` ve `npm run build`; veritabanı değiştiğinde disposable yerel stack'te `npm run test:db` çalıştır.
- Test edilmemiş davranışı doğrulanmış gibi, kurulum bekleyen uygulamayı tamamlanmış gibi raporlama.
- Davetiye üretimi ve şikâyet incelemesi README'deki yönetici SQL akışıyla yapılır; kullanıcı arayüzünden yönetici yetkisi atanmaz.

## v0.2 ekonomi ve yönetim

- İlk iki migration değişmez. Yeni dosyalar yalnızca ek migration olarak gelir; canlı kullanıcı, daire, mesaj, oy, davetiye ve eski kasa defterine geriye dönük düzeltme uygulama.
- Bütün ekonomik işlemler önce building, sonra wallet/dues/poll/election kilidi alır. `wallet_post` ve `treasury_post` yalnızca iç işlevdir; authenticated/anon rollerine grant etme.
- Türkiye günü/haftası `Europe/Istanbul` ile SQL'de hesaplanır. Sadece cari gün maaşı ve cari hafta aidatı; 7 günden eski aktiviteye yeni maaş/borç yok. Yeni meslek ilk sonraki günde, yeni sakin aidatı sonraki pazarteside başlar.
- Cüzdan bakiyesi ledger ile aynı transaction içinde güncellenir. Günlük gelirde `(user_id,kind,period_key)`, borçta `(user_id,week_start)` ve kasada source_key tekildir. Eski negatif poll hareketlerini treasury_history görünümünde bir kez göster.
- Yönetici yetkisi sunucuda aktif `manager_terms` aralığıyla belirlenir. Aday/oy modeli evet-hayır poll modelinden ayrıdır. Seçmen listesi açılışta sabitlenir, en az 2 seçmen ve 2 oy gerekir. Görev 14 gündür; süresi dolan yöneticinin yetkisini uzatma.
- `apartman-v02-tick` kendi transaction advisory lock'unu kullanır; mevcut `apartman-resolve-polls` görevini kaldırma veya yeniden oluşturma. Test için canlıda tarih değiştirme ya da worker'ı keyfi çağırma.
- Gerekli kontroller: `npm test`, `npm run test:sql`, `npm run test:v02`, `npm run test:ui`, `npm run build`. `test:sql` ve `test:v02` sabit localhost 55432 üzerinde kendi disposable veritabanlarını oluşturur/siler; canlıya yönlendirilemez. `test:db` gerçek yerel Supabase ister; altyapı yoksa engeli açıkça raporla.

## v0.3 RBAC
- v03 migration ve bootstrap ayrı onaylı rollout adımlarıdır. Sahip UUID'sini tahmin etme, hiçbir hesabı otomatik yükseltme.
- Yeni modüllerde katalog izin kodu ve checked sunucu RPC zorunlu. İstemci rolü/metadata yetki kaynağı değildir.
- RBAC yazmalarında ortak 741029030 transaction advisory lock'u yetki kontrolünden önce al; çözümleyicinin VOLATILE snapshot davranışını koru. Yeni yazma RPC'sine AAL2, kapsam, gerekçe, audit ve iptal yarış testleri ekle.
- `npm run test:rbac` CI'da zorunlu. Canlıda fixture, tarih veya seçim sonucu değiştirme.

## Gelişmiş yönetim (PR #4)
- v031/v032/v033 yalnız ayrı rollout onayıyla canlıya uygulanır. Staging ayrıca çalıştırılmaz; eski dört migration değişmez.
- Yeni staff mutasyonları staff_game_write_check + staff_claim_request, AAL2, kapsam, gerekçe ve audit gerektirir. Para silinmeyen ledger ve unique request ile yazılır; ters kayıt telafisi orijinal audit'e bir kez bağlanır.
- Yeni oyuncu mutasyonu assert_player_allowed guard'ını kullanmalı; eski *_before_moderation fonksiyonlarını authenticated'a açma. Aktif JWT ban/mute kontrolünü atlayamaz.
- Seçim müdahalesi snapshot revision ve building lock ile cron/oylar karşısında kontrol edilir; geçmiş aday/oy/görev silinmez. Görev çakışma constraint'i kaldırılmaz; voided kayıtlar etkin yönetici sayılmaz.
- test:advanced CI'da zorunludur. Gerçek MFA/tarayıcı testini fixture SQL testiyle karıştırma.

## A2-2a pasif öğrenme

- `learning_*` tabloları yalnız draft-only private kanıttır; oyuncu/personel/service_role erişimi açma. Taslak başarı veya UNAPPLIED `xp_source_claims` XP yetkisi değildir.
- Sayısal politika ve atomik immutable award receipt uzlaştırması onaylanmadan `a1_fixed_row` veya oyuncu0/0 `a1_assert_actor` korumasını gevşetme. GUC/JWT metadata ile bypass ekleme; bot sabit profilleri korunur.
- Mantıksal modül+aktör kaynak kimliği sürüm/tarih/cihaz değişince yenilenmez. Fixture'lar canlı içerik/seed değildir; gerçek kişi için owner taslak fonksiyonu çağırma.
- Veritabanı regresyonuna `npm run test:learning` dahildir; gerçek Auth/MFA/Realtime kabulünü PostgreSQL stub testiyle karıştırma.

## A2-2b kapalı ilerleme

- Onaylı XP sayıları `xp_policies` sürümündedir; runtime disabled ve yalnız disposable sentetik adaptör vardır. Gerçek adapter/aktivasyon, tavan ve üst aşama seçimleri ayrı onay ister.
- `actor_skills` tek kanonik değerdir. Oyuncu ilk0/0; sonraki değerler immutable claim-bağlı makbuz zinciriyle tam uzlaşmalı. NPC sabit kolunu koru; GUC/JWT bypass ekleme.
- XP yazmaları runtime→building→üyelik→yaptırım→actor sırasını ve sunucu kazanım gününü kullanır. Sürüm/gün/cihaz değiştirmek kaynağı yenilemez; taslak kanıt ödül yetkisi değildir.
- `npm run test:xp` bütün DB regresyonlarına dahildir. Test DB adı bir ek kapatma tedbiridir, owner kontrolünün yerine geçmez. Gerçek oyuncu için sentetik kayıtçıyı kullanma.

- Geç gelen üç başarı, XP vermeyen `xp_level_transitions` olayıyla son140 XP makbuzuna bağlanabilir; modül ödülünü tüketmez veya0 XP makbuzuna çevirmez. Aynı-XP seviye yazması yalnız bu doğrulanmış2→3 olayıyla mümkündür. `test:xp-level` regresyonu zorunludur;140 üstü XP açılmadan birleşik geçmiş uzlaşması ayrıca tasarlanmalıdır.

## A2-2c ertelenen ödül ve birleşik geçmiş

- A2-2b'deki140/2→3 sınırı tarihsel prototiptir. A2-2c, açıkça onaylanan260/440/700 banka tavanı ve3–6 başarı koşullarını yalnız kapalı disposable adaptörde genişletir; canlı aktivasyon veya gerçek worker açma.
- Faaliyet hakkı `xp_activity_usage` ile başarı gününde, XP limiti makbuzun ödeme gününde tüketilir. Entitlement aynı claim'e sabit tam miktar/politikadır; ikinci XP bakiyesi, kısmi ödeme veya yeni claim oluşturma.
- Eski makbuzlar ve140 geçişi salt okunur prefix'tir; yeni XP/başarı olayları `xp_progress_history` içinde sıralı uzlaşır. Geçmiş seviye alanlarını düzeltme/silme. NPC sabit kolu ve ilk oyuncu0/0 korunur.
- Karışık politika sürümleri varsayılan kapalıdır. Eski unpaid starter import'u açık politika/provenance ister; eski practice haklarını sessizce yeniden yorumlama. İptalde geçmiş XP'yi sessizce düşürme.
- `test:xp-deferred` zorunludur. XP paketleri aynı sabit disposable DB adını kullandığından sırayla çalıştır; canlıya yönlendirme veya hosted Auth kabulü diye raporlama.

## A2-2d/1 yalıtılmış içerik önizlemesi

- Öğrenme bileşenlerinin üretim girişi/taşıyıcısı yoktur. `preview-pass`, bellek içi deneme veya örnek ilerleme gerçek tamamlanma/XP yetkisi sayılmaz. d/2 güvenlik ve d/3 tam yol ayrı incelemelerdir.
- Demo cevap fixture'ını src/public'e taşıma, tarayıcıya bundle etme veya gerçek gizli değerlendirme anahtarı diye sunma. Soru/varyant değişikliği kararlı mantıksal modül kodunu yenilemez.
- `test:learning-ui` ve gerçek Chromium `test:learning-browser` localhost yalıtılmış giriş içindir; uzak Supabase'e bağlama. Gerçek API/kimlik/güvenlik/XP kodunu veya eski migration'ları bu UI dilimi için değiştirme.

## A2-2d/2 kapalı güvenilir değerlendirme

- `server/learning` yalnız disposable adaptördür; issuer/DB whitelist'ini, runtime veya `synthetic_disposable` içerik sınırını üretim yetkisi gibi gevşetme. Public RPC, Edge deploy veya gerçek UI bağlantısı ayrı onay/inceleme ister.
- Gerçek kimlik `getClaims(token)` + `getUser(token)` ile doğrulanır; imza kontrolü session iptali değildir. Mutasyonda güncel Auth session/user, üyelik ve yaptırım yeniden denetlenir. Body/metadata, actor/user/rol/XP yetkisi sağlayamaz.
- `apartman_learning_evaluator` NOLOGIN capability'sini authenticated/service_role/personelle paylaşma; yalnız üç dar private işlem içindir, eski XP owner fonksiyonlarını açma. Aktivasyon test helper'ı runtime kilit sırasını korur; GUC/JWT bypass ekleme.
- `learning_success_evidence` mevcut `learning_source_id` claim'inin audit çocuğudur; ikinci kaynak veya XP bakiyesi değildir. Eski verified-XP namespace çakışmasını otomatik taşıma/ödüllendirme. Draft/preview gerçek başarı değildir; gerçek kanıt da XP değildir.
- `test:learning-server`, `test:learning-auth` ve populated XP upgrade kontrolünü koru. Auth HTTP testini sentetik SQL/JWKS'den; yerel GoTrue kabulünü hosted MFA/Realtime/Edge kabulünden ayır. Test runner canlı config okumaz, yalnız kendi disposable kaynaklarını temizler.

## Kapalı süreli öğrenme prototipi

- Yeni `timed_learning_v1` modeli yalnız disposable laboratuvarda açıktır; eski sınav, başarı kapısı ve70/110/uygulama kotalarını bu modele taşıma. Tarihsel politika ve makbuzları değiştirme.
- `actor_skills`, `xp_source_claims`, `xp_award_receipts` ve `xp_progress_history` tek kanonik zincirdir. Aktör genelinde tek aktif faaliyet; sunucu süresi, tamamlanma gününde Türkiye takvimi ve100/35/15 aşağı yuvarlama zorunludur.
- Eski unpaid entitlement bulunan alanda geçiş kapalıdır; bekleyen ödülü sessizce silme/yeniden yorumlama. Yeni opt-in sadece doğrulanmış eski prefix hash'ini saklar; ikinci XP bakiyesi oluşturma.
- `apartman_timed_learner` sadece iki dar kapalı işlem içindir; API/personel/service_role'a verme. Auth HTTP+SQL session, üyelik, yaptırım ve cüzdan denetimleri korunur. Deferred A1/makbuz kontrolleri dar owner kabuğunda doğrulanır; tablo izinlerini açma.
- `preview:timed` sentetik kimlikli yerel laboratuvar, `test:timed-auth` gerçek disposable GoTrue kabulüdür. Test saati sahibin yalnız disposable DB'de değiştirdiği fonksiyondur; istemci tarihi/GUC ile üretim süresi atlanamaz.
- `test:timed`, `test:timed-ui`, `test:timed-auth`, populated upgrade ve mevcut paketler korunur. Üretim App/navigasyonu, gerçek NPC, canlı migration/XP/OP/seed/deploy ayrı onay olmadan açılmaz.

## Kitap ve çift envanter

- Güncel ana daldaki süreli öğrenme erişimi19–22 tarihsel kapalı prototipten sonraki ayrı rollout'tur; bu görev canlı erişimi/XP politikasını değiştirmez. Yeni envanter migration'ı ayrıca onaylanmadan uygulanmaz.
- `inventory_items` tek fiziksel eşya kaydı; `timed_library` doğrulanmış kitap lisansıdır. İkinci OP/XP bakiyesi veya paralel sahiplik deposu ekleme. Satın alma ödeme+lisans+eşya olarak atomik; dolu karakterde sessiz home fallback yoktur.
- Kapasite `Σ(birim×adet)`; karakter10/daire50 yapılandırması pozitif tam sayıdır. Backend kontrollerini veya ortak runtime→building→üyelik→yaptırım→actor kilit sırasını aşma. Aktif okunan kitap taşınmaz; eski daire konteyneri yeni üyeliğe otomatik devredilmez.
- `test:books`, `test:inventory`, `test:inventory-ui`, `test:inventory-auth` korunur. Eski22 migration hash'leri değişmez. `preview:inventory` ile upgrade testi aynı disposable DB'yi kullandığından sırayla çalıştır; canlı snapshot/finalize RPC'sini salt okunur denetim diye çağırma.
- Yayın öncesi gerçek protokol kabulü `prepare:inventory-http` → `test:inventory-http` ile fresh loopback Auth/PostgREST/Realtime üzerinde yapılır. `work/local-status.json` gerçek çalışan fixture'dan üretilir, anahtarlar/loglar Git'e girmez. Önceki SQL JWT köprüsü bu kabulün yerine geçmez; token imzasını PostgREST doğrular. Realtime testi kanal katılımına ek olarak gerçek PostgreSQL CDC system ACK'ini bekler.
- Pages yayını merge/push ile otomatik açılmaz: ayrı manuel yayın onayı, tam main SHA ve doğrulanmış DB proje/sürüm/SQL-hash işaretleri zorunludur. Bu işaretler DB sorgusunun yerine geçmez ve migration öncesi doldurulmaz. Canlı yedek/restore kanıtı olmadan migration GO verilmez; dump/kimlik verisini Git veya Actions artifact'ına koyma. Ayrıntı: `docs/INVENTORY_ROLLOUT_PLAN.md`.
