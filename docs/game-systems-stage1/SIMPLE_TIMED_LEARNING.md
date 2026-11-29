# Sade süreli Tesisatçılık prototipi

Başlangıç: `main` / `62fe3a3` (PR #29). Bu çalışma kullanıcının yeni süreli oynanış isteğini uygular; önceki A2 sınav/öğrenme araştırmalarını silmez. **Üretim özelliği kapalıdır. Canlı bağlantı, migration, seed, XP/OP, Edge, worker, cron veya Pages yayını yapılmamıştır.**

## Çalışan kapsam

| Faaliyet | Süre | Temel XP | Seviye | Ücret |
|---|---:|---:|---|---:|
| Kitap okuma |2 saat|8|0–2|Okuma ücretsiz; kitap bir kez30 OP|
| Özel ders |3 saat|12|0–5|40 OP|
| Üniversite dersi |4 saat|20|3–10|60 OP|
| Örnek tesisat uygulaması |5 saat|30|3–10|0 OP; para ödülü yok|

Tek aktif faaliyet sınırı **aktör genelindedir**, yalnız faaliyet türüne bağlı değildir. Başlangıç/bitiş sunucuda hesaplanır. Çevrimdışıyken zaman ilerler; kendi durumunu açma/yenileme komutu süresi dolanı atomik tamamlar. Yeni faaliyet başlatma da önce eski faaliyeti tamamlar. Bitiş zamanına ulaşmak tek başına cron çalıştırmaz. Tamamlanma günü, `due_at` değil **sunucunun gerçekten sonuçlandırdığı anın** Türkiye günüdür. Ekrandaki sayaç yalnız gösterimdir.

Kitap tek sahiplik kaydıdır. Okuma sayısı makbuzlardan türetilir; ayrıca değiştirilebilir bir okuma sayacı yoktur. Aynı kitabı tekrar satın almak ücret/hak üretmez. İlk okuma8 XP kazandırır ve yetenek havuzunda “öğrenildi” görünür; seviye hâlâ0 olabilir. Üç okuma veya seviye3 kitabı kapatır. Dersle başlayan karakter de ilk gerçek öğrenme sonucunda yeteneği öğrenmiş sayılır. Üçüncü okuma ve seviye3'te temel kitap döneminin bitişi günlükte açıklanır.

Verim aynı aktör, yetenek, faaliyet türü ve **tamamlanma günü** için100/35/15 yüzdedir; XP aşağı yuvarlanır. Örneğin aynı gün üç kitap8/2/1, üç özel ders12/4/1, üç uygulama30/10/4 verir. Türler birbirinin tekrarını tüketmez. Faaliyet sayısı için günlük/haftalık kota yoktur. Bu modelde eski70/110 XP sınırları ve2/gün–7/hafta uygulama hakları kullanılmaz.

Eşikler değişmedi: `[0,20,60,140,260,440,700,1080,1640,2440,3540]`. Yeni modelde seviye yalnız doğrulanmış süreli faaliyet XP'sinden hesaplanır; başlangıç modülü, sınav veya orta eğitim şartı aranmaz. Seviye10 üstüne çıkılmaz. Faaliyet tabloda10'a kadar kullanılabildiğinden,10'da alınan geçerli XP silinmez/kırpılmaz; yeni seviye/prestij eklenmez. Bunun uzun vadeli tasarımı ayrıca incelenmelidir.

## Tek kanonik XP ve eski kayıtlarla uyum

Yeni18. migration: `20261128232432_simple_timed_learning_prototype.sql`. Önceki17 dosya byte bazında aynıdır; SHA-256 envanteri `tests/fixtures/timed/legacy-migrations.json` ile denetlenir.

- `actor_skills` tek XP/seviye; `xp_source_claims` tek kaynak; `xp_award_receipts` aynı değişmez makbuz; `xp_progress_events/evidence` ve `xp_progress_history` aynı birleşik kronolojidir. Yeni XP bakiyesi veya ikinci ödül defteri yoktur.
- Yeni `timed_learning_v1` aynı politika kataloğundadır. Prototip ödülleri ve eşikler sabittir; NULL limitler bu modelde eski kotaların uygulanmadığını açıkça ifade eder. Eski politika satırı/sayıları değişmez.
- `timed_enrollments` yalnız eski doğrulanmış prefix'in hash'ini dondurur. Eski XP tutarını kopyalamaz. Tamamı eski doğrulayıcıdan geçirilmeden opt-in olmaz. Eski unpaid entitlement varsa **geçiş reddedilir**; otomatik taşıma/silme/ödeme yoktur.
- `xp_assert_skill` yalnız opt-in alanlarda yeni uzlaştırıcıyı kullanır. Diğer aktör ve alanlarda eski gövde korunur. Aynı alanda eski/yeni ödül yazıcıları karıştırılmaz.
- Makbuz XP olayı üretir; yeterli eşiklerde aynı XP'de sıralı seviye olayları eklenir. Kanıtı o faaliyetin tek makbuzudur; sahte sınav başarısı üretilmez. Eski `previous_level/next_level` ve140 XP geçişleri yeniden yazılmaz.
- Eski tamamlanma tanımlarında aktör+içerik tekilliği korunur. Sadece doğrulayıcının sabit `timed.*` ad alanındaki süreli tanımlar tekrar edebilir; her tekrarın kaynağı sunucunun verdiği **ayrı gerçek faaliyet UUID'sidir**. İstemcinin tarih/isim/oturum değişikliği kaynak üretmez.

Yeni tablolar: kapalı `timed_runtime`, dört satırlık `timed_activity_catalog`, immutable `timed_enrollments`, tekil `timed_library`, tek aktif indeksli `timed_activities`, faaliyet başına tek `character_journal`. Politika/katalog satırları prototip ayarıdır; gerçek oyuncu, NPC, kurs veya faaliyetin seed'i değildir.

## Atomiklik, güvenlik ve ekonomi

Dar `apartman_timed_learner` NOLOGIN capability'si yalnız `timed_command` ve `timed_snapshot` çalıştırabilir. Private tablolara okuma/yazma ve eski owner XP fonksiyonlarına erişimi yoktur. `anon`, `authenticated`, `service_role` ve personel bu capability'yi almaz. Yeni tablolarda RLS açık, varsayılan GRANT kapalıdır. Definer işlevler boş `search_path` kullanır. İç bağlam ayrıca gerçek DB bağlantısının owner veya özel capability üyesi olmasını ister.

`server/timed/service.mjs` önce mevcut gerçek `getClaims(token)` + `getUser(token)` doğrulayıcısını kullanır. Kimlik/rol/XP/tarih istemci gövdesinden alınmaz. DB ve issuer yalnız loopback disposable adresleridir; production adapter/listener yoktur. SQL kilitleri altında Auth kullanıcı/session/expiry, aktif üyelik, yaptırım ve sahip olunan oyuncu yeteneği tekrar denetlenir. Oturum iptali geçerli imza ile eşdeğer değildir; güncel `auth.sessions` kontrol edilir.

Kilit sırası: eski XP runtime → timed runtime → kapalı eski öğrenme runtime → bina → üyelik → yaptırım advisory lock → cüzdan → actor → Auth kullanıcı/session → katalog → skill. Mevcut kaba runtime kilidi bütün prototip yazmalarını seri yapar; basit ve güvenlidir, gelecekte yüksek trafik için daraltılmalıdır.

Tamamlama: sunucu faaliyeti → aynı claim → doğrulanmış tamamlanma → XP makbuzu → kanonik XP/seviye olayları → günlük → finished. Bütün zincir aynı transaction'dır. Deferred A1/makbuz kontrolleri dar owner kabuğundan çıkmadan **isimleriyle** çalıştırılır ve yeniden deferred yapılır; capability'ye tablo izni açılmaz. Böylece commit sırasında owner yetkisinin kaybolması eksik kayıt doğurmaz. Çoklu ardışık sonuçlandırma ve rollback ayrıca testlidir.

Kitap30, ders40/60 OP ücretleri mevcut `wallet_post` ve `wallet_transactions` üzerinden atomik düşer. Yalnız yeni `learning` negatif hareket türü eklenir. Tekil satın alma/faaliyet isteği aynı ücretin ikinci kez düşmesini engeller. Meslek, maaş, ek iş, aidat, kasa ve mevcut ekonomik kısıtlar değişmez. Ödeme/başlatma hatası faaliyeti yarım kaydetmez. Geçerli sonuçlandırmadan sonra uygun olmayan ikinci faaliyet reddi, önceki tamamlanmayı kaybettirmez. Belirsiz ağ hatasında UI başarı iddia etmez; yeni mutasyon öncesi durumun yeniden alınmasını ister.

Ban/üyelik kaybı/oturum iptalinde süresi bitmiş faaliyet ve ücreti korunur, ödeme duraklar; geçerli erişim geri geldiğinde normal sonuçlandırılır. Yeni iptal/iade mekaniği icat edilmemiştir. Kullanıcı başına teknik16 bekleyen istek/iki bağlantı sınırı bir oyun hakkı veya deneme kotası değildir.

## Karakter günlüğü ve gizlilik

Faaliyet başına **bir** immutable günlük kaydı vardır. Aynı metin içine uygun öğrenme, faaliyet, verim düşüşü, seviye ve kitap kapanışı olayları eklenir. Her türde üç Türkçe varyanttan sunucu rastgele seçer; metin bir kez saklanır, sayfa yenilemede değişmez. Öğretmenler/atölye prototip sağlayıcılarıdır; gerçek NPC kimliği veya konutu oluşturulmaz.

Günlük mevcut sosyal gizlilik sınırına uyar: giriş yapmış **aynı apartmandaki** komşular görebilir; anonim internete veya başka apartmana açılmaz. Yalnız profil kimliği, kullanıcı adı ve faaliyet metni/zamanı döner. Auth, cüzdan, kişisel XP defteri, yaptırım, personel rolü ve gizli işlem kayıtları diğer oyuncuya verilmez. Son50 kayıt gösterilir, eski kayıtlar silinmez; uzun geçmiş için sayfalama sonraki dilimdir. Günlük metni arayüzde HTML olarak çalıştırılmaz.

## İzole önizleme ve görsel kanıt

```sh
npm run preview:timed
# http://127.0.0.1:5181/apartman-online/#/dairem/yetenekler
npm run test:timed-browser
```

Mevcut disposable PostgreSQL17 servisi `127.0.0.1:55432` hazır olmalıdır. Sunucu sadece kendisinin oluşturduğu yeni `apartman_timed_preview` DB'sini kullanır; aynı isim önceden varsa durur. Kapanışta yalnız kendi DB'sini temizler. Canlı ortam değişkeni/config okunmaz.

İnceleme Yetenekler, Kitapçı/Kütüphane ve Profil/Günlük alt bölümlerindedir. Ana üretim menüsü ve `App.tsx` değiştirilmez. `TimedSkills` ve `CharacterJournal` daha sonra mevcut Dairem/profil kabuğuna bağlanabilecek ayrık bileşenlerdir. Bu PR'da gerçek profil sekmesinin canlı entegrasyonu yapılmaz.

Bu UI laboratuvarında iki **sentetik kimlik**,2.000 OP test bütçesi, gerçek disposable SQL ve ayrı test saati araçları kullanılır. Bunlar normal oynanış değildir; canlı başlangıç300 OP değişmez. Sanal saati yalnız owner test fikstürü `timed_now()` fonksiyonunu disposable DB'de değiştirerek ilerletir. Üretim migration'ındaki saat `clock_timestamp()`'tır; kullanıcı tarihi veya GUC atlaması yoktur. Gerçek Auth testinde Auth oturum saati sanal faaliyet saatinden bağımsızdır.

[Chromium kanıt raporu](../design/timed-learning/report.json):320/390/768/1440 px, açık/koyu; içerik pikselleri de boşluk kontrolünden geçer. UI trafiği yalnız loopback; uzak istek yok. Örnek görseller:

| Görünüm |390 px|1440 px|
|---|---|---|
| Aktif okuma |[açık](../design/timed-learning/active-390-light.png) / [koyu](../design/timed-learning/active-390-dark.png)|[açık](../design/timed-learning/active-1440-light.png) / [koyu](../design/timed-learning/active-1440-dark.png)|
| Yetenekler |[açık](../design/timed-learning/skills-390-light.png) / [koyu](../design/timed-learning/skills-390-dark.png)|[açık](../design/timed-learning/skills-1440-light.png) / [koyu](../design/timed-learning/skills-1440-dark.png)|
| Kütüphane |[açık](../design/timed-learning/library-390-light.png) / [koyu](../design/timed-learning/library-390-dark.png)|[açık](../design/timed-learning/library-1440-light.png) / [koyu](../design/timed-learning/library-1440-dark.png)|
| Kendi günlüğü |[açık](../design/timed-learning/journal-390-light.png) / [koyu](../design/timed-learning/journal-390-dark.png)|[açık](../design/timed-learning/journal-1440-light.png) / [koyu](../design/timed-learning/journal-1440-dark.png)|
| Komşunun günlüğü |[açık](../design/timed-learning/neighbor-journal-390-light.png) / [koyu](../design/timed-learning/neighbor-journal-390-dark.png)|[açık](../design/timed-learning/neighbor-journal-1440-light.png) / [koyu](../design/timed-learning/neighbor-journal-1440-dark.png)|

## Canlıya açmadan önce

1. İçerik/oynanış ve ekran onayı. Gerçek öğretmen/üniversite erişimi ve prototip fiyat dengesi ayrıca ele alınmalı; gerçek konut hizmeti yoktur.
2. Bekleyen eski ödüller için açık model geçişi/telafi kararı. Bu PR bunları fail-closed korur. Yeni aktör backfill'i veya NPC oluşturma yapmaz.
3. Üretim Auth+sunucu adapter'ı, en az yetkiyle deploy, hosted MFA/Realtime ve çok cihazlı kabul. Test DB allowlist'ini gevşetmek tek başına üretim hazırlığı değildir.
4. Yeni modelin Dairem ve sınırlı public profile görünümüne gerçek entegrasyonu, eski politika karışımını önleyen kullanıcı geçişi.
5. Canlı hedef/migration geçmişi/backup/oyuncu özetleri ve kilit süresi incelemesi; ayrı migration, özellik açma ve yayın onayı.

Migration'lar CHECK/index/FK/işlev değiştirdiği için kısa tablo kilitleri alır (`lock_timeout5s`). Büyük makbuz tablolarında indeks/constraint taraması süreleri staging'de ölçülmeli. Üretimde hiçbir SQL denenmedi.

Geri alma: üretim UI zaten değişmez; kapalı feature'i kapalı tutmak yeterlidir. Testte runtime kapatılır, disposable DB silinir. İlerleme oluşmuş gerçek DB'de eski şemaya kör downgrade/kolon veya geçmiş silme yapılmaz; ileri telafi migration'ı ve backup planı gerekir. Politika iptali kazanılmış XP'yi sessizce düşürmez.

## Dosya envanteri

|Alan|Dosyalar|
|---|---|
|Tek ek migration|`supabase/migrations/20261128232432_simple_timed_learning_prototype.sql`|
|Dar Auth/DB adapter|`server/timed/service.mjs`; eski `server/learning` değişmedi|
|Bağımsız UI|`src/timed/model.ts`, `src/components/timed/{TimedSkills,CharacterJournal}.tsx`, `timed.css`|
|İzole taşıyıcı|`tools/serve-timed-preview.mjs`, `tests/fixtures/timed-preview`, `tsconfig.timed-preview.json`|
|Yeni testler|`tests/timed-learning{,.test,-auth,-upgrade}.mjs`, `tests/timed-ui.mjs`, `tests/fixtures/timed`|
|Mevcut test entegrasyonu|`tests/xp-deferred.mjs`, eski trusted fixture'ın17-migration pencere kontrolü, `tools/test-learning-auth.mjs`|
|Kanıt|`tools/check-timed-preview.py`, `docs/design/timed-learning`|
|Dokümantasyon/CI|Bu belge, `SIMPLE_TIMED_VERIFICATION.md`, README/AGENTS, package scripts, mevcut workflow'a yalnız test adımları|

Yeni bağımlılık yok; lockfile, sanat, üretim App/navigasyon/API/Auth/MFA/RBAC/ekonomi işlevleri ve eski migration'lar değişmedi. Yeni politika altyapısı yalnız bu ek migration'daki uyumluluk dallarıyla genişletildi.
