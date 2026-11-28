# A2-2c — Ertelenen tam ödüller ve kontrollü0–6 ilerlemesi

Taban main: `b18c88ca33a8b14e3673d911ab14c36923da3496` (PR #26). Bu dilim önceki A2-2b prototipindeki140 tavanını ve yalnız2→3'e özel ilerlemeyi, kullanıcının **yeni onayladığı** kurallarla genişletir. Eski15 migration değişmez. Gerçek içerik/oyuncu/NPC seed'i veya canlı Supabase bağlantısı yoktur. İki kapı da üretimde kapalıdır; yalnız sentetik disposable PostgreSQL adaptörü vardır.

## Onaylı politika

Birikimli XP: `[0,20,60,140,260,440,700,1080,1640,2440,3540]`. Ödüller: yönlendirme12 (bir kez), başlangıç32 (alan başına üç ayrı modül), kurs24, kitap bölümü8, başarılı uygulama18. Oyuncu genel günlük110, alan günlük70 XP. Ödüller **tam** ödenir; sığmayan miktar kesilmez, yeni kaynak yaratılmaz, hak silinmez.

| Bekleyen hedef | Gerekli XP | Başlangıç başarısı | Orta kurs | Orta uygulama | Geçici XP tavanı |
|---|---:|---:|---:|---:|---:|
|3|140|3|0|0|260|
|4|260|3|1|3|440|
|5|440|3|2|6|700|
|6|700|3|3|10|700|

Seviye1/2,20/60 XP ile açılır.3–6 ardışık değerlendirilir; önceki aşamanın koşulu atlanmaz.7–10 eşikleri önceki politikada saklıdır, fakat ilerleme ve700 üstü XP kapalıdır. Uygulama hakları alan başına2/gün,7/hafta; Türkiye haftasında pazartesi1, … pazar7 birikimli açılır. Başarısız deneme kotası, bonus, ücretli iş/işletme XP'si, tek kaynaktan çoklu alan veya giriş serisi eklenmez.

Statik `xp_c_policies` altı aşamayı, mevcut `xp_policies` kimlik/sürümüne FK ile bağlar; CHECK'ler onaylı sayılarla eşitliği zorlar. Migration yalnız bu politika metadatası ve **disabled** C runtime satırı ekler. Gerçek içerik veya ödül kaydı eklemez.

## Faaliyet, hak ve ödeme ayrımı

| Olgu | Kanonik kayıt | Ne zaman? |
|---|---|---|
|A — Gerçek doğrulanmış tamamlanma|Mevcut `xp_verified_completions`, tek `xp_source_claims` çocuğu|Güvenilir adaptör başarıyı doğruladığında; bu PR'da yalnız owner sentetik test adaptörü|
|Faaliyet hakkı tüketimi|`xp_activity_usage`, claim PK/FK|Başarılı uygulamanın sunucu doğrulama günü/haftası; XP ödemesinden bağımsız|
|B — Ödül hakkı|`xp_reward_entitlements`, aynı claim PK/FK|Tamamlanmayla aynı transaction'da; tam miktar+politika sürümü immutable|
|C — XP ödemesi|Mevcut `xp_award_receipts`, aynı claim'e tek makbuz|110/70 ve banka sınırı izin verdiğinde, **gerçek ödeme gününde**|
|Kanonik değer|Mevcut `actor_skills`|Makbuz ve ardışık seviye olayıyla aynı transaction'da|

Kuyruk ayrı mutable bakiye değildir. Bekleyen = ödül hakkı − ödeme makbuzu − immutable iptal. Miktar yalnız bekleyen hak olgusudur; kişisel XP/OP sayılmaz. Hak güncellenmez/silinmez, başka aktör/alan/politikaya aktarılmaz. Aynı claim üzerinden tek tam ödeme vardır; parça/remaining-XP defteri yoktur.

`xp_content_authorizations` sonlu ve **önceden owner tarafından onaylanmış** içerik tanımlarını kararlı `logical_content_id` ile eşler. Definition ve logical ID ayrı UNIQUE'tir; aynı içeriği yeni isimle yeniden yetkilendirme reddedilir. Aşama etiketi immutable'dır: starter, study, basic_practice, middle_course, middle_practice vb. Başlangıç/normal kurs ve temel uygulama orta başarıya otomatik dönüşmez. Gerçek kurs takvimi, eğitmen kapasitesi ve erişim ön koşulları bu katalog tarafından açılmaz.

Bu kayıt **içerik kataloğu**, ikinci oyuncu kaynak defteri değildir. Asıl kaynak kimliği hâlâ aktör+kararlı definition kodundan türeyen mevcut UUID'dir; tarih/oturum/cihaz/sürüm içermez. Yönlendirme global bir kez kalır. Bilinmeyen definition, rastgele claim, cevap anahtarı veya istemci miktarı hak vermez.

**Güven sınırı:** DB owner'ın farklı logical ID'lerle semantik olarak aynı metni onaylamasını veritabanı anlayamaz. Gerçek adaptör, onaylı içerik manifesti ve gerçek faaliyet kimliğinin tekilliğini güvenilir şekilde üretmelidir. Testteki nonzero hash, insan öğrenmesinin/okuma süresinin kanıtı değildir. Oyuncu/personel/service_role bu kayıtları oluşturamaz; üretim adaptörü yoktur.

## Kuyruk algoritmaları

| Alternatif | Sıra | Kazanç | Ödünleşim |
|---|---|---|---|
|**Alan başına FIFO + en eski ödenebilir baş (prototipte seçildi)**|Her alanın en eski geçerli/ödenmemiş başı; bunlar arasında sunucu tamamlanma zamanı+claim UUID sırası|Yeni ödül eskisini atlayamaz; bloke alan diğer alanları durdurmaz; açık ve tekrar üretilebilir|Eski32 sığmazken aynı alanın yeni8'i sığsa bile bekler; kapasite az kullanılabilir|
|Bütün uygun öğeler arasında en eskiyi seç|Tüm pending ödülleri tara, o anda tam sığanı seç|Alan içindeki küçük kalan kapasiteyi kullanabilir|Daha karmaşık adalet/izleme; büyük başın küçük yeni öğelerle sürekli ötelenmesini ayrıca incelemek gerekir|

Seçilen algoritma **disposable prototip tercihi**; üretim kuyruk adaleti kabulü için incelemeye sunulur. Tam32 ödül en çok70/110 günlük kapasiteye sığabilir; yeni faaliyetler zaman sırasının arkasına eklenir. Sonlu daha eski başlar ödenince eski uygun başın önü açılır. Gün/hafta/cihaz değiştirmek sırayı yenilemez. Aynı zaman damgasında claim UUID kararlı bağlayıcıdır.

Banka/başarı, politika, ban veya üyelik engeli nedeniyle hiçbir zaman uygunlaşmayan bir hakkın süresiz beklemesi algoritmik ödeme garantisi değildir. Özellikle6/700 sonunda uzmanlık açılana kadar bekleyen haklar kalabilir. Otomatik expiry, sıra kapasitesi veya hak silme icat edilmedi. Aynı alandaki başın kalan banka boşluğuna sığmaması da başarıyla üst aşama açılana kadar bilinçli başta beklemedir; başarı kaydı XP ödeme şartına bağlı olmadığından dairesel bir bağımlılık kurulmaz.

`xp_c_process_rewards(actor)` private, owner-only ve disposable-only bir **tetiklenebilir SQL işleyicisidir**. Cron/worker/Edge Function veya giriş tetikleyicisi yoktur. Çevrimdışı sakin, hesabı/üyeliği geçerliyse güvenilir gelecek zamanlayıcı tarafından işlenebilir; giriş/last_seen ödeme koşulu değildir.

İşleyici her tam ödemeden sonra başları, günü ve banka sınırını yeniden değerlendirir; tüm uygun ödüller bittiğinde durur. Pozitif miktar+110 günlük tavan döngüyü doğal olarak sınırlar; yeni bir sayısal batch kotası yoktur. Tekrar çağrı yeni XP yaratmaz. `paid` yalnız o çağrıda gerçekten yazılmış makbuzları içerir. Eski `award_verified_xp(claim)` de sırayı atlamaz; işleyiciye yönlendirir. Ertelenmiş hedef için dönen composite'in `claim_id` alanı NULL'dır, başarılı ödeme değildir; önceden ödenmişse aynı immutable makbuzu döndürür. Bu internal protokol frontend'de kullanılmaz.

## Hak zamanı ve ödeme zamanı

Başarılı yeni practice INSERT'i, `xp_activity_usage` satırı ve ödül hakkıyla birlikte atomiktir. Kullanım anahtarları sunucu `verified_at` anının `Europe/Istanbul` gün/haftasından hesaplanır. İstemci süre/tarih/başarı iddiası kabul edilmez. Başarısız doğrulama,2/gün veya açılmış7/hafta ihlali bütün tamamlanma/claim yazmasını geri alır. Tekrar çağrı aynı başarıyı döndürür, ikinci kullanım yaratmaz.

Pazartesi kullanmayan salı iki farklı uygulama tamamlayabilir. Pazartesi bir kullanım yapan salı yalnız bir ek kullanım yapabilir. Ödeme çarşamba veya başka haftaya geçse de kullanım satırı yerinde kalır; ödeme yeni hak tüketmez/eski hakkı yeniden açmaz. Giriş tek başına hiçbir satır yazmaz.

XP makbuzu **kilitlerden sonra** sunucu saatini alır,110/70 limitlerini o ödeme günü için tekrar kontrol eder. `reserved_on`, faaliyet günü veya çağıranın verdiği geçmiş tarih kullanılmaz. Politika sürümleri arasında önceki günlük ödemeler toplama dâhildir. İptal sonrası hak iadesi/yeniden deneme/geri alma için yeni kural eklenmez; kabul edilmiş geçmiş kullanım sessizce silinmez.

## Eski15 migration'dan uyumluluk

Migration hiçbir eski satırı değiştirmez veya geçmişi otomatik içe almaz. Testte önce gerçek15 şema kurulur:140 XP, eski XP'siz2→3 olayı, üç ödenmemiş starter, eski ödenmemiş ve ödenmiş practice oluşturulur.16 öncesi/sonrası tüm eski tablolar count+JSON hash ile karşılaştırılır; Auth/RPC/RLS/ACL/trigger/publication/cron metadatası ve diğer constraint'ler korunur.

Eski starter kanıtında **ödül politikası FK'sı yoktu**; geçmiş sürüm kimliği yalnız zamandan güvenle çıkarılamaz. Bu yüzden `xp_c_import_starters(actor,policy_id,version,approval_ref)` açık ve owner-only bir uyumluluk adımıdır. Her eski unpaid starter için `xp_legacy_reward_approvals` provenance kaydı oluşturur,32 XP hakkını aynı claim'e bağlar. Aynı onayla tekrar çağrı yeni hak yaratmaz; farklı onay/politika sessizce yazılamaz. Canlıda çağrılmadı; gerçek backfill ayrı onay ister.

Eski **ödenmemiş practice** otomatik alınmaz: eski prototipte tamamlanmaların faaliyet hakkı ödeme gününde kontrol edildiğinden, bütün eski başarıları bugünkü bütçeye taşımak geçmiş kotayı yeniden yorumlar. Eski ödenmiş practice, tarihsel ödeme günü/haftasında tüketilmiş hak olarak korunur ve yeni kullanımlarla birlikte konservatif sayılır. Eski unpaid practice için güvenilir dönem/politika uzlaştırması ayrı inceleme ister. Bu sınır, henüz hiç canlı eğitim açılmamış prototip için de testle belgelenmiştir.

Kurulum anı `xp_c_runtime.installed_at` sunucu saatiyle immutable tutulur. Eski claim'ler, açık starter uyumluluk onayı olmadan yeni hak elde edemez. Tarihsel tablo yazmaları/değişmez kayıtlar silinerek yeni kaynak üretilmez.

## Birleşik denetlenebilir kronoloji

Eski makbuzların `previous_level`/`next_level` alanları ve `xp_level_transitions` kayıtları **aynıdır**. Onları artık “son makbuz her zaman son seviye” varsayımıyla okumak doğru değildir.

`xp_progress_history` private, SECURITY INVOKER bir UNION görünümüdür:

1. Legacy XP makbuzları (sonradan entitlement edinemez), kendi immutable sequence sırasıyla.
2. Eski140/2→3 olayı, `basis_claim` makbuzunun hemen ardından.
3. Yeni `xp_progress_events`, aktör/alan başına kilit altında artan `step` sırasıyla.

Yeni XP olayının FK'sı tek `xp_award_receipts` makbuzudur; snapshot'ları makbuzla tam eşleşmelidir. Yeni makbuz yalnız XP artırır, seviye aynı kalır; ardından koşulları sağlanan her seviye için **birer** XP'siz level olayı yazılır. Her level olayı o andaki immutable başarı kümesini `proof_ids` ve FK'lı `xp_progress_evidence` ile tutar. Sonradan iptal edilmiş kanıt geçmiş olayı yeniden yazmaz/demote etmez; yeni ilerleme için güncel, iptal edilmemiş kanıt gerekir.

`xp_assert_skill` bütün kronolojinin önce/sonra XP ve seviye sürekliliğini denetler. Kanonik XP her zaman **tüm XP makbuzlarının toplamıdır**; yeni her makbuzun tek bir olay karşılığı olmak zorundadır. Kanonik son XP/seviye, birleşik geçmişin sonuyla eşleşir. Başarı snapshot'ları politika koşullarını sağlamalı ve aynı oyuncu/alanın FK'lı kayıtlarıyla tamamlanmalıdır. Olaylar ikinci bir bakiye veya ikinci kaynak defteri değildir.

A1 fixed-row guard yalnız aynı kimlikte, bu olayla tam eşleşen yeni kanonik değeri kabul eder. Oyuncu ilk0/0, bot sabit kolu ve aktörsüz eski oyun korunur. `ensure_player_actor` mevcut700/seviye6'yı sıfırlamaz. Eski140 geçiş tablosu yeni INSERT'e kapatılır; yeni3–6 geçişleri genel kronolojiyi kullanır.

Bu sayede eski140/seviye3 oyuncusunun pending32+32+32 ödülü sonradan236 XP'ye ödenirken, eski makbuzlar ve eski2→3 olayı geçerli kalır. Yeni olumlu makbuzlar seviye3'ten devam eder; geçmişe yeni değer yazılmaz.

## Politika sürümleri ve iptal

Hak miktarı ve politika kimliği başarılı faaliyet anında sabittir. Prototipte **hak sürümü = aktif ödeme sürümü** şartı vardır. Yeni sürümün ilerleme satırları onaylı değilse C kapısı işlemi reddeder. Eşdeğer sayılarla bile eski sürümün bekleyen hakkı aktif farklı sürüme otomatik taşınmaz. Diğer alanın uygun yeni sürüm başı ödenebilir; aynı alanın eski bloke başı FIFO'da korunur. Günlük tüketim veya başarı geçmişi sıfırlanmaz.

Gelecek alternatifler: eski politika tavanıyla ödeme, yeni ortak tavanla ödeme veya onaylı eşdeğerlik geçişi. Bunlar farklı oyuncu adaleti/limit çatışmaları doğurabilir. Bu PR hangisinin canlı oyun kuralı olduğunu seçmez; varsayılan güvenli blokajdır. Testte aktif sürüm eskiye döndürüldüğünde eski hak, sabit miktarıyla ödenir.

Mevcut `xp_completion_revocations` silinmeyen iptal izi olarak kullanılır. Unpaid iptal edilmiş kaynak ödenmez; entitlement silinmez. Geçici ban/üyelik kaybı ödeme ve yeni kabulü engeller, hakkı yok etmez. Ödenmiş bir kaynak sonradan iptal edilirse geçmiş makbuz/XP sessizce düşürülmez; gerçek telafi miktarı, itiraz ve seviye etkisi ayrı karar ister. Çift idempotency/claim defteri eklenmez.

## Kilitler, güvenlik ve performans sınırı

Ortak runtime FOR UPDATE → building → membership → yaptırım advisory key741032 → actor → kanonik alanlar (kod sırası), gerekli Auth/katalog kilitleri. Aynı runtime, C açma/kapatma, eski politika pointer'ı, source iptali, tamamlanma ve ödeme yarışlarını serileştirir. C runtime guard'ı eski runtime çitini paylaşır; işleyici C satırını plain MVCC okuyarak ters row-lock döngüsü kurmaz. Ödeme zamanı son beklenen kilitlerden sonra alınır ve aynı zamanın günü için limit tekrar denetlenir.

Bütün yeni tablolar RLS açık/politikasız; anon/authenticated/service_role için CRUD/TRUNCATE ve internal EXECUTE kapalıdır. Yeni fonksiyonlar SECURITY INVOKER, boş search_path ve bağımsız owner sınırı kullanır. Public RPC, JWT/GUC bypass, personel yetkisi veya istemci XP parametresi yoktur. Normal maaş/aidat/seçim/sohbet/RBAC/MFA tabloları değiştirilmez.

Eski global çit küçük pilot için basittir; tüm oyuncuların ödemeleri de sıraya girer. Ayrı aktör çitlerine bölmek, SKIP LOCKED veya çoklu gerçek worker bu PR'ın işi değildir. FIFO baş sorgusu, receipt/entitlement/usage/event FK ve alan indeksleriyle desteklenir; büyük dünya throughput'u ölçülmüş değildir. Kuyruk sayısal kapasitesi/otomatik TTL onaylanmadığından eklenmedi. Arz yalnız onaylı sonlu içerikten gelir; üretimde içerik ve operasyonel backlog izlemesi ayrıca gerekir.

## Test ve tekrar üretim

```sh
npm run test:xp-deferred
npm test
npm run test:ui
npm run build
# Bütün geçmiş PostgreSQL paketleri:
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
python3 -m unittest discover -s analysis/xp-balance -p 'test_*.py' -v
npm run test:db
```

XP paketleri **sırayla** çalıştırılır: mevcut kapalı test kapısına uygun sabit `apartman_a22b_xp` disposable DB adını paylaşırlar. Bağlantı sabit `127.0.0.1:55432`dir, environment/hosted URL okuyamaz. Paket kendi DB'sini oluşturur ve finally ile siler. Test clock'u owner tarafından yalnız bu disposable DB'deki `xp_server_now()` fonksiyonu değiştirilerek modellenir; üretimde client tarih/süre/başarı parametresi yoktur.

Yeni33 grup; 60/70+32,110 ortak sınır, duplicate/paralel ödeme,2/7/güne açılan hak ve hafta taşması, FIFO/bağlayıcı sırası/cross-field,260/440/700,1/3–2/6–3/10 ve yanlış aşama, eski15 upgrade/pending32, aynı anda XP/başarı iki sırası, transaction rollback, kaynak/ban/üyelik/iptal/alias, politika sürümleri, gece yarısı/lock beklemesi, kapanma, immutable geçmiş, A1/NPC/diğer oyun verilerini kapsar. Bütün eski tabloların hash'leri migration sırasında aynı, diğer constraint ve Auth/RPC/ACL/RLS/trigger/cron/publication tanımları beklenen dar farklar dışında aynıdır.

Yerel sonuç: **95/95 kaynak testi** (önceki92 korunur), yeni33 gruplu paket dahil **13 PostgreSQL paketi**, statik UI/build ve önceki70 araştırma testi başarılı. Frontend asset hash'leri aynı. Eski15 migration byte'ları golden SHA256 fixture ile korunur. CI database job'una yalnız `test:xp-deferred` eklenir; Pages yayını aynı koşullara bağlıdır.

**Gerçek kabul sınırı:** `test:db`, tam disposable Supabase için `work/local-status.json` olmadığından başlatılamadı. Gerçek Auth HTTP/MFA/Realtime/cron ve tarayıcı öğrenme kabulü yapılmadı. SQL fixture'larında Auth/JWT/MFA/cron registry stub'ları vardır; gerçek servis kabulü sayılmaz. Öğrenme içeriği, kitap/kurs/eğitmen kapasitesi veya mesleki iş oyunculara açılmadı.

## Açık kararlar ve sonraki güvenli adımlar

- İki FIFO alternatifinden üretim adaleti/underfill tercihi; hiçbiri canlıda aktive edilmedi.
- Eski pending başlangıçların gerçek politika kökeni ve ayrı canlı import onayı; belirsiz legacy practice uzlaşması.
- Farklı politika sürümlerinin ortak günlük tavanı ve eşdeğerlik geçişi.
- İptal edilmiş ödenmiş kaynağın telafisi/itirazı; otomatik XP/seviye azaltma yok.
- Gerekirse önerilecek queue kapasitesi/izleme/TTL; bu PR sayı/son kullanma tarihi eklemez.
- Gerçek içerik manifesti, kalıcı faaliyet kanıtı, aşama erişimi ve gerçek adaptörün güvenlik/pedagoji testleri.
- Gerçek zamanlayıcıya güvenilir owner yetkisiyle bağlama, hata/yeniden deneme ve gözlemleme; cron/worker oluşturulmadı.
- 7–10 uzmanlık koşulları ve700 üstü ilerleme ayrı onay ister.

## Migration ve geri dönüş

Yeni `20261128185641_a22c_deferred_rewards_progression.sql`: sekiz private tablo, kapalı view, static onaylı metadata, yeni guard'lar ve mevcut internal fonksiyon uyarlamaları. Eski15 dosya ve uygulama kodu aynı. Eski makbuzdaki üç CHECK, **satır değerleri değişmeden**700/6 sınırına genişler. Bu ALTER'lar ve trigger oluşturma relation kilitleri alır; CHECK doğrulaması mevcut makbuz tablosunu tarayabilir. Tablo rewrite veya oyuncu backfill yoktur. `lock_timeout=5s`; büyük veri maliyeti varsayılmamalıdır.

Canlıya uygulanmadı. Önce ayrı onay, doğru hedef/migration geçmişi, mevcut RPC/cron/metadata ve oyuncu/bakiye/skill/claim/makbuz/seçim/sohbet/rol özetleri gerekir. Eski prototip kapalı ve trusted write işleyicileri duruyor olmalı. Migration transaction içinde uygulanır; hata geri alır. Sonrasında aynı özetler karşılaştırılır; runtime kapalı kalır. Starter import, içerik yetkilendirme, actor backfill ve gerçek zamanlayıcı **ayrı** onay ister.

Uygulanmamış kod geri alınabilir. Yeni olay veya140 üstü XP oluşmuşsa eski140 guardına kör dönüş, eski makbuzları değiştirme ya da DROP/DELETE ile temizleme yapılmaz. Önce iki runtime kapalı tutulur; kayıtları koruyan forward migration/telafi tasarlanır. Birleştirme veya canlı yayın bu teslimin parçası değildir.
