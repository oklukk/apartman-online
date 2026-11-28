# PR #26 hedefli revizyon — geç gelen başarı ve seviye3

## Kesin sonuç ve kök neden

İncelenen `d97f557c8c18e2563d61327f65b063f944b49b83` sürümünde **hayır**: oyuncu önce140 XP'ye ulaşıp sonra üç başlangıç modülünü tamamladığında seviye3'e geçemiyordu. Aynı senaryo yeni eklemeli migration ile **evet**:140 XP korunarak seviye3'e geçiyor. Üretim erişimi kapalıdır; bütün deneyler disposable veritabanındadır.

Yeniden üretim (başarılar ve faaliyetler yalnız sentetik):

| Adım | XP | Başlangıç başarısı | Eski sonuç |
|---|---:|---:|---|
|Yönlendirme12 +16 farklı kitap bölümü×8, günlere dağıtılmış|140|0|Seviye2|
|İlk modülün ayrı doğrulanmış başarısı|140|1|Seviye2,32 XP denemesi reddedilir|
|İkinci modülün başarısı|140|2|Seviye2,32 XP denemesi reddedilir|
|Üçüncü modülün başarısı|140|3|**Seviye2'de kilitlenir**,32 XP denemesi reddedilir|

Seviye yalnız yeni bir pozitif XP makbuzu yazılırken hesaplanıyordu. Başarı kaydı kanonik seviyeyi yeniden değerlendirmiyordu;140+32 mevcut test güvenlik tavanını aşınca yeni makbuz da oluşamıyordu. A1 fixed-row guard aynı XP ile seviye değiştirmeyi tamamen reddediyordu.

Önceki pozitif test modülleri **XP'den önce** tamamlıyordu. Negatif test140 XP ve eksik başarıda seviye2'yi doğrulayıp duruyordu. Ardından üç başarıyı ekleyip seviye3 bekleyen test eksikti. İlk yeni test mevcut kodda `actual level:2 / expected level:3` ile başarısız oldu; bu kapsam eksikliği giderildi.

## Çözüm: ödülsüz ve immutable başarı geçişi

Yeni `20261128181147_a22b_level_achievement_transitions.sql`, önceki14 migration'a dokunmaz. Politika, ödüller,110/70 sınırları,140 test tavanı veya gerçek aktivasyon değiştirilmez. Migration yeni tabloyu **boş** oluşturur; mevcut başarıları arayıp seviye yükseltmez.

`private.xp_level_transitions` ikinci bir XP bakiyesi veya ödül defteri değildir. Sabit2→3 başarısını kaydeder:

- Aktör/alan,2→3 ve olay anındaki140 XP.
- **Son** pozitif XP makbuzuna FK; makbuzun sonucu140 XP/seviye2 olmalı.
- Aynı aktör ve alandaki üç ayrı başarılı modülün claim'lerine ayrı FK'lar; modül sıraları1/2/3 olmalı.
- Kullanılan politika kimliği/sürümü ve sunucu geçiş zamanı.
- `(actor_id,skill_code,next_level)` UNIQUE; UPDATE/DELETE/TRUNCATE yasak.

Üç kanıt için ayrı FK sütunları, bu dilimdeki kesin üç modül şartını referans bütünlüğüyle tutar. Kaynak kimliği yeniden üretilmez, ikinci claim defteri kurulmaz. `at_xp` olay bağlamıdır; değişen bakiye değildir. `actor_skills` tek kanonik seviye/XP kaynağı olmaya devam eder.

`xp_reconcile_level(actor,skill)` yalnız DB owner + mevcut disposable adaptör sınırında çalışır. Runtime→building→membership→yaptırım→actor kilit sırası korunur. Hesap, üyelik, ban ve kanonik tutarlılık denetlenir. Yeterli XP veya üç geçerli başarı yoksa olay oluşturmaz. Üçüncü gerçek başarı kabul edildiğinde AFTER INSERT yeniden değerlendirme yapar. XP makbuzundan sonraki kontrol de aynı mekanizmayı kullanır:

- **XP önce:** son makbuz140/seviye2'dir. Son başarı geldiğinde tek geçiş olayı oluşur; XP sabit kalır.
- **Başarı önce:** son XP makbuzu zaten seviye3 hesaplar. İkinci bir geçiş olayı oluşturulmaz.
- **Eşzamanlı:** aynı runtime/actor çiti iki sırayı da serileştirir. Her ikisinde kanonik sonuç140/seviye3'tür; çift ödül veya çift geçiş oluşmaz.

Yeni event INSERT guard'ı bütün alanları sunucuda hesaplar; AFTER INSERT yalnız `actor_skills.level` değiştirir. Event+kanonik seviye aynı transaction'dadır; deferred A1 denetimi son tutarlılığı yeniden kontrol eder. Hata son başarı/claim/event/seviye değişikliğini birlikte geri alır. Yeni API, oyuncu/personel/service_role grant'i veya GUC/JWT bypass yoktur. Tablo RLS açık/politikasız, yeni fonksiyonlar SECURITY INVOKER+boş search_path ve kapalı EXECUTE ile korunur. NPC kolu ve ilk oyuncu0/0 kuralı aynıdır.

## Makbuz zinciri ve A1 uzlaşması

Pozitif XP makbuzlarının toplamı, önce/sonra zinciri ve son XP'si aynen denetlenir. Yeni event yoksa seviye son makbuzdan gelir. Geç gelen başarı eventi varsa ayrıca son140/seviye2 makbuzuna, aynı alanın1/2/3 başarılarına ve2→3 koşuluna bağlanması gerekir; kanonik seviye bundan türetilir. Eski makbuzun seviye2 sonucu **seviye3 olarak yeniden yazılmaz**.

A1 fixed-row guard sadece aynı oyuncu/alan için **aynı140 XP'de**,2→3 ve geçerli immutable event'le eşleşen ek yolu kabul eder. Diğer aynı-XP güncellemeleri, geriye gidiş ve makbuzsuz XP artışı reddedilir. `a1_assert_actor` değişmedi; yeni `xp_assert_skill` üzerinden iki geçmişi birlikte denetler. `ensure_player_actor` mevcut140/seviye3'ü sıfırlamaz.

Denetimde iki olgu ayrı görünür: `xp_award_receipts` gerçek ödülü, `xp_level_transitions` XP'siz başarı geçişini gösterir. Günlük/haftalık kullanım sorguları yalnız pozitif XP makbuzlarını saymaya devam eder. Eski makbuzun tekrar okunması tarihsel seviye2'yi döndürebilir; bu güncel kanonik seviye3'ü geri almaz.

## Ödül ve taşma hakkında seçilmeyen kararlar

Her modülün politikadaki ödülü **32 XP** olarak kalır. Geçiş, bu ödülü0 XP'ye çevirmez; ödenmiş/tüketilmiş saymaz.140'ta yapılan32 XP talebi aynı şekilde reddedilir; ilgili claim başarı kaydıyla birlikte **ödüllendirilmemiş** kalır. Kısmi XP, kırpma, otomatik erteleme veya140 üstü birikim eklenmedi. Bu ödüllerin gelecekte nasıl ele alınacağı hâlâ açık politika kararıdır.

Başarı ve XP ayrı olgulardır. Test kayıtçısı gerçek olmayan sentetik başarıyı kaydeder; ardından ayrı ödül denemesi yapar. Bir çağıran başarı+ödül denemesini tek transaction'a koyup ödül hatasını transaction'ı iptal edecek şekilde dışarı bırakırsa başarı ve geçiş de geri alınır; bu atomiklik gereğidir. Gelecekteki gerçek adaptör başarılı öğrenme ile ödülün durumunu ayrı raporlamalı, doğru başarıyı başarısız ödül gibi göstermemelidir. Otonom commit/yarım kayıt çözümü eklenmedi.

Geçişten **önce** iptal edilmiş veya taslak/başarısız kanıt kullanılamaz. Sonradan yapılan iptal geçmiş event'i değiştirmez ve otomatik seviye düşürmez; mevcut ödüller gibi açık telafi/geri alma politikası gerekir. Üretimde böyle bir işlem başlatılmadı.

Bu model yalnız onaylı0–3 dilimidir.140 üzerinde pozitif XP sonradan açılırsa level event'inden sonraki XP zinciri için ayrıca birleşik kronoloji/uzlaşma geliştirilmelidir; yalnız tavan CHECK'ini kaldırmak yeterli değildir.

## Tekrar üretim ve regresyonlar

```sh
npm run test:xp        # Eski28 kontrol + gerçek14→15 veri korumalı yükseltme testi =29 grup
npm run test:xp-level  #15 migration üzerinde aynı28 kontrol +11 yeni senaryo =39 grup
npm test
npm run test:ui
npm run build
```

`test:xp` eski14 şemada140 XP+3 başarı ile seviye2 kilidini **yeniden** doğrular, tüm mevcut tabloların count+JSON hash'lerini ve RLS/ACL/fonksiyon/trigger/cron/publication özetini alır.15. migration'ı uygular; eski veriler birebir aynı, yeni tablo boş ve seviye hâlâ2 olmalıdır. Ancak ayrı ve açık `xp_reconcile_level` çağrısından sonra140/seviye3 olur. Transaction rollback'i şema ve fixture'ları geri alır. Böylece eski kodu doğrulayan28 grup korunur; yeni migration'ın populated veri üzerinde eklemeli olduğu da sınanır.

`test:xp-level` aynı eski28 grubu15. migration uygulanmışken tekrar çalıştırır. Ek11 senaryo:

1. Önce140 XP, sonra üç başarı; tek event, makbuzlar değişmez, ödül kaynakları tüketilmez.
2. Önce üç başarı, sonra XP; seviye XP makbuzunda açılır, gereksiz event yok.
3. Replay, kapalı erişimler, RLS, doğrudan seviye yazma, immutable geçmiş, NPC ve disabled runtime.
4. Başarısız/taslak/önceden iptal edilmiş kanıtla geçiş olmaması.
5. Günlük110/70 tamamen doluyken aynı başarı koşuluyla XP'siz geçiş.
6. Event sonrası zorlanmış hatada tam rollback; yeniden denemede tek başarılı sonuç.
7. Sonradan iptal edilmiş kanıtın geçmişi sessizce değiştirmemesi.
8. Önceki şemadan kalabilecek140/üç başarı durumunda açık uzlaştırma.
9. Kilitte çakışan XP-önce istekleri; sonra tek başarı geçişi.
10. Kilitte çakışan başarı-önce istekleri; son XP makbuzunda geçiş.
11. İki oturumda aynı son başarının tekrarı; tek tamamlanma ve tek seviye geçişi.

Eski14 migration byte bazında korunur; frontend, kilit dosyası, ekonomi/sohbet/seçim/RBAC/MFA ve önceki araştırma kodu değişmez. CI yalnız `test:xp-level` ek kontrolünü kazanır; yayın koşulları aynıdır. Gerçek Auth/MFA/Realtime kabulü bu SQL testlerinden çıkarılamaz. Tam disposable Supabase yapılandırması yoksa `test:db` engeli ayrıca raporlanır.

## Rollout ve geri dönüş

Bu revizyon canlı bağlantı, migration, seed, XP/seviye verme, merge veya yayın yapmaz. Pasif şema üzerinde geçmiş denetimi ve ayrı kullanıcı onayı gereken önceki rollout kuralları geçerlidir. Yeni tablo/indeksler ve trigger'lar oluşturulur; eski tabloda rewrite/backfill yoktur. `lock_timeout=5s` korunur. Yeni migration mevcut kayıtları kendiliğinden uzlaştırmaz.

Event varsa eski guardı geri yüklemek kanonik seviye3 ile son XP makbuzunun seviye2'si arasında tutarsızlık yaratır. Bu nedenle uygulanmış revizyonu DROP/DELETE veya kör eski fonksiyon kopyasıyla geri almayın. Önce runtime kapalı tutulmalı, kayıtlar korunmalı; gerekirse veri korumalı forward migration tasarlanmalıdır. Testteki sentetik pozitif kaynakları veya event'leri canlı üretim yetkisi saymayın.

Yerel teslim sonucu:92/92 kaynak testi, statik UI, build,12 PostgreSQL paketi ve70 önceki araştırma testi başarılı. Üretim asset hash'leri aynı. `test:db`, `work/local-status.json` eksik olduğu için başlatılamadı; gerçek Auth/MFA/Realtime kabulü yapılmadı. Commit'e bağlı güncel CI durumu PR açıklamasında kaydedilir.
