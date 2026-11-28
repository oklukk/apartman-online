# A2-2d/2 — Kapalı sunucu değerlendirmesi ve tekil başarı kanıtı

Taban: `main / 8590f8e17b2b036452646ea66074e046c5f9846e` (PR #28).
Yeni migration: `20261128202455_a22d2_trusted_learning_evidence.sql`, mevcut
Supabase CLI 2.75.0'ın `migration new` komutuyla oluşturuldu. İlk 16 migration
değişmez. Canlı proje bağlantısı, migration, seed, backfill, Edge deploy, cron,
gerçek oyuncuya başarı/XP veya Pages yayını yapılmaz.

**Gerçekten çalışan kapsam:** disposable PostgreSQL'de atomik değerlendirme ve
tekil kanıt; iki gerçek yerel Supabase Auth hesabı ve ayrı oturumlarla HTTP kimlik
doğrulaması. **Üretime hazır/aktif öğrenme iddiası yoktur:** değerlendirme tanımları
yalnız sentetik test içeriğidir; üretim adaptörü ve anahtar yayını bulunmaz.

## Güven sınırları

```text
Authorization: Bearer <access token>
  → yapılandırılmış Auth origin'inde getClaims(token) + getUser(token)
  → doğrulanmış subject / session_id / exp (metadata veya body kimliği değil)
  → ayrı, dar PostgreSQL sunucu rolü
  → runtime → building → membership → sanction → actor
  → güncel Auth kullanıcısı/oturumu + katalog/ön koşul kontrolü
  → sunucunun verdiği deneme + immutable DB değerlendirme tanımı
  → başarılıysa tek mevcut kaynak claim'inin çocuğu olan başarı kanıtı

XP tamamlanması / ödül hakkı / ödeme / actor_skills yazısı YOK
```

Önizleme `preview-pass`, `learning_evidence_drafts.draft_pass`, doğrulanmış başarı,
kaynak rezervasyonu ve XP ödemesi ayrı olgulardır. Yeni kanıt hiçbir eski taslağı
otomatik yükseltmez. `LearningCenter`, `LearningExercise`, `ReviewPort`, gerçek
App/navigasyon/API ve dört ana sekme değişmez. Önizleme `validReview` fonksiyonu
`verified_success` sonucunu kabul etmez; canlı başarıya örtülü dönüşüm yoktur.

## Auth: imza, güncel hesap ve iptal birbirinden ayrıdır

`server/learning/service.mjs`, mevcut sabit sürümlü Supabase SDK'sının `AuthClient`
işlevlerini kullanır:

1. Token açıkça `getClaims(token)`'a verilir; `getSession()` veya doğrulanmamış
   decode fallback'i kullanılmaz. JWKS/asimetrik imza doğrulaması SDK'dadır;
   HS256 için SDK Auth sunucusuna gider. `allowExpired` veya istemci JWKS verilmez.
2. Yapılandırılmış **sabit issuer**, authenticated audience/role, UUID subject ve
   session, sunucu saatinde exp/nbf ve anonim olmayan kimlik denetlenir. JWT'nin
   kendi issuer alanı fetch adresi oluşturmaz. Redirect takip edilmez.
3. Her istekte ayrıca `getUser(token)` ile güncel Auth kullanıcısı okunur;
   kimlik eşitliği ve e-posta doğrulaması aranır. `user_metadata` yetki değildir.
4. SQL mutasyonunda gerçek `auth.users` ve `auth.sessions` tekrar kontrol edilir:
   doğrulanmış, silinmemiş/anonim olmayan, Auth banı bulunmayan hesap; aynı subject'e
   ait mevcut session ve geçerli `not_after`; token exp; üyelik ve oyun banı.
5. Auth/session satırları `FOR SHARE` ile transaction boyunca korunur. İmzanın
   geçerli olması, çıkıştan sonra session'ın hâlâ var olduğu anlamına gelmez.
   Katalog veya kaynak beklemesinden sonra exp ve erişim yeniden değerlendirilir.

Yerel GoTrue sürümünde çıkıştan sonra `getUser(old JWT)` de reddedildi. Buna güvenip
SQL kontrolü kaldırılmadı: gerçek testte istek Auth kontrolünü geçtikten sonra
runtime kilidinde bekletildi, **Auth HTTP logout** yapıldı, ardından kilit bırakıldı.
İstek kanıt yazamadan reddedildi. Bu, kontrol ile mutasyon arasındaki yarışı sınar.

Oyun banı mevcut `player_blocked(user,false)` ve 741032 yaptırım kilidini kullanır.
Susturma sohbet anlamını korur; yeni genel öğrenme cezasına çevrilmez. Personel
rolü öğrenme yetkisi sağlamaz; normal öğrenmeye yeni MFA zorunluluğu da eklenmez.
Aktörü/üyeliği olmayan hesabın **mevcut oyunu** kullanması engellenmez; sadece bu
kapalı değerlendirme yolunda yeni actor veya backfill kendiliğinden oluşturulmaz.

Resmi belgeler ve changelog incelendi:
[getClaims](https://supabase.com/docs/reference/javascript/auth-getclaims),
[getUser](https://supabase.com/docs/reference/javascript/auth-getuser),
[session iptali](https://supabase.com/docs/guides/auth/sessions#how-to-ensure-an-access-token-jwt-cannot-be-used-after-a-user-signs-out),
[changelog](https://supabase.com/changelog.md).
Yeni CLI v3 yerel varsayılanlarına dayanılmadı; kurulu v2 ile yalnız dosya oluşturuldu.

## İki işlem sözleşmesi — henüz açık HTTP endpoint'i yok

Sunucu modülü dinleyici/deploy başlatmaz. Disposable test, gerçek Auth HTTP ile
kimliği doğrulayıp dar SQL fonksiyonlarını çağırır. Gelecekteki Edge/HTTP katmanı,
bu sözleşmeye ek olarak parse öncesi body boyutu ve origin/transport denetimi ister.

| İşlem | Kabul edilen JSON | Sonuç |
|---|---|---|
| `start(authorization, body)` | `{moduleCode}` | `attempt_ready`: deneme UUID, modül/alan, public soru, expires_at; veya önceden var olan kendi `verified_success` projeksiyonu |
| `submit(authorization, body)` | `{attemptId, response}` | `retry` + açıklama; veya tek kanonik `verified_success`, her ikisinde `xp_awarded:false` |

`response`: `{choice}`, `{steps}` veya `{pairs}`. Body'de user/actor/building/rol,
istemci tarihi, XP, variant veya içerik sürümü eklemek ret sebebidir. Submit hedef
modülü bile istemciden almaz: sunucunun verdiği attempt içinden bulur. Başka kişiye
ait veya uydurma deneme kabul edilmez. Başka modülün cevabı o modülün anahtarıyla
eşleşemez. Cevabın tam şekli ve eşleşmesi SQL'de değerlendirilir.

Doğrulama/ağ/SQL hatası genel `LearningDenied` döndürür; DB tanımı, cevap anahtarı,
raw token veya SQL hata ayrıntısı kullanıcıya taşınmaz. Commit sonucu belirsizse
başarı uydurulmaz; aynı attempt/cevap güvenli şekilde yeniden gönderilebilir.

## Soru sürümleri ve cevapların korunması

`learning_assessment_definitions`, `learning_modules` üzerindeki değişmez mantıksal
modüle bağlanır. Anahtar `(module_code, variant_id, revision)`; public soru, private
beklenen yanıt, feedback, onay/provenance ve bütünlük özeti aynı immutable tanımdadır.
Yeni sürüm yeni satırdır; eski deneme/kanıtın FK'sı eski satıra bağlı kalır.

Public soru yalnız id/version/title/scenario/kind/options/items alanlarını taşıyabilir.
Seçenek ve eşleştirme öğelerinde yalnız id/label vardır; gizli alan, null/tekrar eden
ID, eksik veya bilinmeyen seçenekli ölçüt reddedilir. Sunucunun açık çıktısında doğru
cevap, definition hash, answer hash, kaynak claim'i veya rol bulunmaz. Kanıtın özel
özeti de kullanıcıya gönderilmez; düşük entropili cevaplar için hash'i gizli anahtar
yerine sunmak doğru değildir.

**Üretim anahtarı bu repo'da hazırlanmadı.** Test yükleyicisi mevcut 12 kod / 24
senaryo biçimini kullanır, açıkça `SENTETİK TEST` işaretler ve her çalıştırmada yeni
seçenek ID'leri oluşturur. Sentetik ölçüt test için ilk seçenek/gösterilen sıra gibi
bir oracle'dır; gerçek senaryoların doğru eğitim cevabı olduğu iddia edilmez.
Eski `evaluation-private.json` veya taslak cevap anahtarları sunucuya import edilmez.
Eski taslak fixture'ı yalnız **eski kayıt uyumluluğunu kuran SQL testinde** kullanılır.

Migration gerçek tanım seed'i içermez. Tanım kabulü dahi yalnız disposable DB ve
`synthetic_disposable` provenance ile mümkündür. Üretim içerik yazarlığı/onayı ve
gerçek kapalı anahtar yükleme süreci ayrıca incelenmelidir. İki tanınmış varyant
ezberlenebilir; sunucuda karşılaştırma insan öğrenmesini veya bot olmadığını kanıtlamaz.

## Deneme, sonuç ve kanıt

| Yeni kayıt | Anlamı / sınırı |
|---|---|
| `learning_service_runtime` | Kurulumda `disabled`; yalnız `apartman_a22d_learning` DB'sinde kapalı test modu açılabilir |
| `learning_assessment_definitions` | Sürümlü, owner-only test tanımları; gerçek içerik değil |
| `learning_assessment_revocations` | Tanım iptalinin değişmez izi; yeni değerlendirme durur, geçmiş satırlar silinmez |
| `learning_attempts` | Sunucunun verdiği kullanıcı/aktör/alan/modül/varyant/sürüm bağlı kimlik; issued session audit bilgisidir, logout'u engelleyen session FK'sı değildir |
| `learning_attempt_results` | Attempt başına tek terminal sonuç; ham yanıt yerine 32-byte cevap özeti ve doğrulayan session/zaman |
| `learning_success_evidence` | Aktör+alan+modül başına tek başarı; mevcut claim'e FK; başarılı attempt/sonuç/tanım referansları |
| `learning_success_revocations` | Kanıt iptali; kanıt/source silinmez veya ikinci başarı için yeniden kullanılamaz |

Bir modülde açık, cevapsız ve süresi geçmemiş attempt varsa `start` onu döndürür;
paralel start iki açık attempt oluşturamaz. Yeni attempt DB `gen_random_uuid()` ile
üretilir. Sunucu en az sunulmuş uygun varyantı seçer; istemci seçim yapamaz.
Başarı zaten varsa yeni varyant/attempt yerine mevcut kanıt döner.

Attempt terminaldir: aynı cevabın tekrarı önceki sonuca döner; farklı cevapla aynı
attempt'i yeniden değerlendirme reddedilir. Yanlış cevap sonrasında yeni attempt
açılabilir. Yanlışlık başarı, uygulama hakkı veya ödül üretmez; günlük başarısız
deneme kotası yoktur. Aynı kullanıcı başka geçerli oturum/cihazdan devam edebilir;
başka kullanıcı aynı kimliği kullanamaz. İki gerçek A oturumunun paralel gönderimi
tek sonuç/kanıt/source üretti.

Teknik attempt süresi, verildiği token'ın expiry'si ile sunucu saatinden bir saatin
kısasıdır. Süre dolunca ücretsiz yeni attempt açılır; seviye/başarı kaybı, XP veya
uygulama hakkı cezası, UI geri sayımı ve yeni oyun takvimi oluşturulmaz. Bu kapalı
prototipin teknik sınırı, gelecekteki canlı UX için ayrıca gözden geçirilecektir.
Terminal başarılı isteğin replay'i güncel erişim kontrolünden geçmek şartıyla eski
sonuca dönebilir; süresi dolmuş **token** ise her durumda reddedilir.

Kanıt özeti UUID, user/actor/skill/module, attempt, revision/varyant, gerçek doğrulayan
session, claim/source, private tanım ve cevap özeti, sonuç ve UTC epoch zamanından
yeniden hesaplanabilir. SQL testi bağımsız hesaplayıp bütün kanıtlarla karşılaştırır.
Hash dışarıya verilecek dijital öğrenme sertifikası değildir; DB audit bütünlüğüdür.
Ham yanıt, e-posta, JWT ve cevap anahtarı kanıta kopyalanmaz. UUID/session audit
saklama ve hesap silme/anonymization politikası ileride ayrıca kararlaştırılmalıdır.
Auth soft-delete erişimi keser; kalıcı geçmişi sessizce silen cascade eklenmez.

## Tek kaynak defteri ve eski kayıtlarla uyum

Önemli mevcut ayrım:

| Yol | Kararlı kaynak |
|---|---|
| A2-2a taslak | `starter_learning`, `learning_source_id(actor,module)` |
| A2-2b/c sentetik tamamlanma | `verified_learning`, `xp_completion_source_id(actor,module,'starter')` |
| Yeni d/2 kanıtı | **Aynı eski mantıksal `learning_source_id` claim'inin çocuğu** |

Yeni başarı `reserve_xp_source` ile eski claim varsa birebir onu kullanır; kaynak
miktarı/bakiyesi yoktur. Varyant, revision, cihaz, tarih ve session kaynak ID'sine
girmez. Taslak satır, claim ve geçmiş hash'i değişmez; **yeni** Auth/değerlendirme
gerekir. Taslak başarı ön koşul değildir, otomatik kanıt veya ödül hakkına dönüşmez.

Aynı mantıksal modül için eski sentetik XP namespace'inde claim/completion bulunursa
yeni kanıt işlemi **kapalı ret** verir; farklı namespace ile ikinci rezervasyon
üretmez. Bu uyuşmazlık owner tarafından açık uyumluluk kararı olmadan çözülmez.

`xp_verified_completions` içine yazılmadığından A2-2c'nin AFTER INSERT kabul,
entitlement ve seviye trigger'ları çalışmaz. `xp_reward_entitlements`,
`xp_award_receipts`, `xp_activity_usage`, `xp_c_process_rewards` ve `actor_skills`
değişmez. Her iki XP runtime kapalı olmak zorundadır. Mevcut 110/70 ve 2/gün,
7/hafta politikaları değiştirilmez veya bu PR'da tüketilmez.

**d/3 engeli:** Mevcut XP completion guard/adapter CHECK'i sentetik tamamlanmaya ve
diğer namespace'e bağlıdır. Yeni kanıtı cast edip bu eski test fonksiyonuna vermek
güvenli entegrasyon değildir. Onaylı provenance köprüsü aynı claim'i ve semantik
tekilliği korumalı; eski taslak/ödenmiş/sentetik çift-namespace durumlarını açıkça
ayırt etmeli; yeni reviewed adapter/guard uyarlaması ayrı migration ve test ister.
Bu PR bu köprüyü veya gerçek ödül hakkını açmaz.

## Yetki, kilit ve işlem sınırları

- Yeni tablolar private, RLS açık; PUBLIC/anon/authenticated/service_role/personel
  için okuma/yazma izni yoktur. Değişmez kayıtlarda UPDATE/DELETE/TRUNCATE reddedilir.
- `apartman_learning_evaluator` **NOLOGIN, NOINHERIT, NOBYPASSRLS** capability'dir;
  migration hiçbir kullanıcıya/role üyelik vermez. Aynı adlı rolün beklenmedik üyeliği, ayrıcalığı veya sahipliği varsa kurulum mevcut rolü değiştirmeden durur. Tablo izni veya eski owner XP
  fonksiyonu izni yoktur. Yalnız context/start/submit private fonksiyonları açıktır.
- Üç dar `SECURITY DEFINER` fonksiyonunun sahibi postgres, search_path boştur.
  Kimlik DB'de JWT imzasıyla yeniden doğrulanmaz: bu capability yalnız gerçek Auth
  doğrulayan güvenilir sunucuda kullanılabilir. Sunucu DB credential'ının çalınması
  ayrıcalıklı adaptör ihlalidir; bu rol tarayıcı/PostgREST/personelle paylaşılmaz.
- Normal sıra: mevcut XP runtime kilidi → learning runtime → building → üyelik →
  741032 yaptırım → actor → Auth user/session → katalog. Context tekrarları aynı
  transaction'ın mevcut kilitlerini kullanır. Katalog/kaynak beklemesinden sonra
  erişim/exp tekrar kontrol edilir. READ COMMITTED gerekir.
- Owner test aktivasyonu `learning_set_disposable` ile aynı sırada yapılır; doğrudan
  admin tablo UPDATE'i desteklenen uygulama yolu değildir. Runtime iptali ile bekleyen
  mutasyonun yarışı test edilir. DB owner her zaman DDL/rol/trigger değiştirebilir;
  kötü niyetli owner'a karşı kriptografik güvenlik iddiası yoktur.
- Auth hard-delete gibi dış transaction'lar farklı kilit sırası kullanabilir;
  PostgreSQL deadlock/timeout'ta bütün işlem geri alınır ve başarı uydurulmaz.
  Henüz public HTTP retry politikası yoktur; aynı attempt/yanıt tekrar güvenlidir.
- Başlangıçta 2 bağlantı, en çok 16 uçuş/bekleme işi, 5 s Auth/bağlantı/kilit ve
  8 s SQL timeout; yanıt en çok 4096 byte, public soru en çok 8192 byte, en çok
  8 seçenek. Bunlar teknik kaynak sınırlarıdır; günlük oyuncu kotası değildir.
- Mevcut ortak runtime row lock'u bütün değerlendirmeleri serialize eder; bu kapalı
  prototip için tutarlılık tercihi, yüksek kullanıcı yükü için performans kabulü
  değildir. HS256 akışında claims ve güncel user için iki Auth HTTP isteği olabilir.
  Canlı öncesi pooler/gecikme, audit büyümesi ve alan/oyuncu ölçeği ölçülmelidir.
- Cevapsız attempt birikimi modül başına bir açık kayıtla sınırlıdır. Terminal
  başarısız audit geçmişinin uzun dönem saklama/kapasite politikası açık iştir;
  bu nedenle sistem henüz halka açılmaz. Otomatik ceza/ödül süresi sonu eklenmez.

## Yürütme katmanı seçenekleri ve maliyet

| Seçenek | Değerlendirme |
|---|---|
| **Edge Auth doğrulaması + dar DB login/capability + atomik private SQL** | Önerilen gelecek aday: Pages statik kalır; getClaims/getUser Edge'de, güncel session ve bütünlük DB'de. DB credential yalnız sunucu secret'ı; pooler/transaction/SET LOCAL ROLE ve Deno sürücüsü ayrıca incelenir. Bu PR'daki Node modülü yalnız disposable karşılığıdır; Edge handler/deploy yoktur. |
| Authenticated'a genel owner XP/RPC açmak | Reddedilir: imza/rol tek başına kanıt değildir; istemci XP veya başarı belirleyemez. Mevcut owner fonksiyonları service_role'a topluca açılmaz. |
| Ayrı Node uygulama sunucusu | Teknik olarak aynı modül uyarlanabilir; mevcut ücretsiz statik mimariye yeni sürekli servis ekler. Bu PR'da kurulmaz/önerilen zorunlu kaynak değildir. |

Yerel Docker/CI dışında bulut kaynak açılmadı, ücretli servis yoktur. Gelecekte Edge
ücretsiz planı için [resmi limitler](https://supabase.com/docs/guides/functions/limits)
256 MB bellek, 2 s CPU/istek ve 150 s wall clock sınırı belirtir. Bu prototip
gerçek Edge gecikme/yük/maliyet testi değildir. Aylık invocation/DB bağlantı bütçesi,
gerçek kullanıcı yükü ve planın o tarihteki limitleriyle ayrıca doğrulanmalıdır.

## Testler ve tekrar üretim

```sh
npm test
npm run test:ui
npm run test:learning-ui
npm run build
# Önceden var olan sabit localhost:55432 disposable PG için:
npm run test:learning-server
npm run test:xp-deferred
# Yalnız kendi etiketli geçici PG + GoTrue konteynerlerini oluşturur/temizler:
npm run test:learning-auth
```

Auth testi `work/local-status.json`, hosted env, project-ref veya gerçek anahtar
okumaz. JWT/admin/DB parolaları her çalıştırmada bellekte üretilir, loglanmaz.
Host portları yalnız 127.0.0.1:55434 ve :59991; GoTrue ve PostgreSQL imajları
digest ile sabittir. PG verisi tmpfs'tedir; yalnız o çalıştırmanın oluşturduğu
konteynerler/network temizlenir. Var olan isim varsa üzerine yazılmaz. CI database
işine iki ayrı server/gerçek-Auth adımı eklendi; deploy koşulları değişmedi.

**Sonuçlar:** 108 kaynak testi; mevcut UI, fixture strict TS/SSR ve build; 13 eski
PostgreSQL paketi; 22 yeni SQL grubu; eski XP paketi sonunda 2 ek populated-upgrade
kontrolü (33 eski + 2 = 35); 12 gerçek GoTrue HTTP grubu; 70 çevrimdışı araştırma
testi başarılıdır. d/1 Chromium önizlemesi 320/390/768/1440 açık-koyu ve 40 görüntü
piksel kontrolüyle `--verify-only` geçti; tarihsel PNG'ler değişmedi.

[Kapsam matrisi ve koruma özeti](A2_2D2_VERIFICATION.md) gerçek Auth ile sentetik
kontrolleri ayırır. Tam eski `test:db`, `work/local-status.json` yokluğunda engellidir;
yeni yerel GoTrue testi bunun Auth bölümüne gerçek kanıt ekler, Realtime/PostgREST/
MFA/UI veya bütün Supabase stack kabulünün yerine geçmez. ES256 imza yolu sentetik
JWKS ile kriptografik test edildi; gerçek GoTrue HTTP imzalama yolu HS256'dır.

## Sonraki onaylar ve geri dönüş

1. İçerik/yetki incelemesi ve taslak PR onayı; birleştirme/yayın yapılmaz.
2. d/3 için güvenilir üretim tanımları, kaynak namespace geçişi ve XP provenance
   köprüsü; kitap/uygulama/yönlendirme tam yolu ve gerçek ödül projeksiyonu.
3. Canlıdan önce ayrı hedef/migration kaydı ve populated-data hash/rol kontrolü;
   gerçek projenin signing-key/session ayarları, Edge/pooler/secret/abuse sınırları,
   gerçek Auth/MFA/Realtime ve cihaz kabulü. Hiçbiri bu PR ile otomatik onaylanmaz.

Geri dönüşte önce yeni sunucu capability erişimi kapatılır/runtime devre dışı
bırakılır; immutable kanıt/source geçmişi silinmez. Bu PR'da canlı uygulanmadığından
şu an Git commit'ini geri almak yeterlidir. İleride veri oluşmuş migration'ı DROP/
truncate ile geri almak yerine erişimi kapatan ek migration gerekir; owner rolü
diğer ortamlarda kullanılıyorsa rolü körlemesine DROP etmeyin. Yeni migration yalnız
ek tablolara/role/GRANT'a dokunur; tablo DDL kilitleri ve application rollout ayrı
bakım adımında gözden geçirilmelidir.
