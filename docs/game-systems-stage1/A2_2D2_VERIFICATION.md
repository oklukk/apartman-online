# A2-2d/2 — Kabul kapsamı ve koruma kanıtı

Bu rapor üç kanıt sınıfını ayırır: **gerçek yerel Auth HTTP**, gerçek PostgreSQL
üzerinde **sentetik Auth bağlamı**, bağımsız **sentetik JWKS/şema** testleri.
Canlı proje, Edge deploy, PostgREST, MFA, Realtime ve gerçek eğitim aktivasyonu yoktur.

## Gerçek yerel Auth HTTP — 12 grup

Komut: `npm run test:learning-auth`. İki yeni disposable Auth hesabı; A için iki
ayrı gerçek oturum, B için logout/yeniden giriş/hesap kapatma kullanılır.
İzolasyon: GoTrue v2.186.0 + PostgreSQL 17, digest ile sabit imajlar; loopback
portlar, tmpfs DB, çalıştırma başına rastgele anahtar/parolalar ve güvenli cleanup.
Bu, Studio/Kong/PostgREST dahil tam Supabase CLI stack'i değildir.

| Grup | Gerçekte doğrulanan |
|---|---|
| 1 | Auth HTTP ile oluşturulan/giriş yapan A'nın kendi modülünü başlatması; gerçek getClaims/getUser istekleri |
| 2 | B adına işlem, A'nın attempt'ini B ile kullanma ve kimlik/rol/XP/tarih body alanlarının reddi |
| 3 | Sahte imza, boş token, yanlış issuer/audience, yerel anahtarla imzalanmış süresi dolmuş sentetik token |
| 4 | Yanlış cevap/completed bayrağının kaynak veya başarı oluşturmaması |
| 5 | **A'nın iki farklı gerçek session'ından paralel gönderim**, tek kanıt; tekrar ve sonraki start aynı kanıta döner |
| 6 | A'nın üç sıralı başlangıç başarısı; B ve başka yetenek ön koşulu karşılayamaz |
| 7 | Gerçek Auth admin HTTP account ban/unban sırasında outstanding cevabın reddi |
| 8 | SQL fixture'ında üyelik kaybı sonrası **gerçek tokenlı** isteğin reddi; orijinal üyelik SQL ile hassasiyet kaybetmeden geri yüklenir |
| 9 | SQL fixture'ında mevcut oyun banı aktifken **gerçek tokenlı** isteğin reddi; Auth banından bağımsız |
| 10 | Auth kontrolünü geçmiş istek SQL runtime kilidinde beklerken **gerçek Auth logout**; session silinmesinden sonra kanıt yazamama |
| 11 | Yeni gerçek B oturumundan sonra **Auth admin HTTP soft-delete**; hesabın eski isteğinin reddi |
| 12 | Kaynak/kanıt/audit var; raw cevap/hash/key dışarı çıkmaz; kanonik XP, mevcut oyun kayıtları ve XP tabloları değişmez |

Üyelik/oyun-ban fixture'ı SQL ile hazırlanır; bu, üyelik/ban işleminin gerçek UI
veya PostgREST üzerinden uçtan uca test edildiği anlamına gelmez. Auth HTTP gerçekten
çalışır; öğrenme start/submit ise test edilen sunucu modülüne yapılan çağrıdır,
yayımlanmış bir HTTP öğrenme endpoint'i veya Edge handler değildir.

Geçersiz/süresi dolmuş test tokenları gerçek yerel Auth yoluna gönderilir; doğal
bir saatlik expiry'yi bekleme testi yapılmaz. Gerçek GoTrue yolu HS256'dır.
Asimetrik ES256/JWKS kriptografik doğrulaması ayrıca sentetik JWKS ile test edilir;
gerçek hosted projenin anahtar rotasyonu denendiği iddia edilmez.

## PostgreSQL — 22 yeni grup + 2 populated-upgrade kontrolü

Komut: `npm run test:learning-server`. Gerçek transaction, FK/UNIQUE/CHECK, trigger,
RLS/GRANT, row/advisory lock; Auth kullanıcı/session satırları **sentetiktir**.

| İstenen güvenlik durumu | Kontrol |
|---|---|
| Boş eklemeli migration / rollback | Eski tüm tablo count+hash ve fonksiyon/ACL eşitliği |
| En az yetki | Yeni tablolar dört role kapalı; evaluator yalnız üç checked private fonksiyonu çalıştırabilir |
| Rol adı çakışması | Beklenmedik mevcut capability üyeliği kurulumu durdurur; var olan rol değişmeden kalır |
| Kullanıcı/actor/skill/session | Başkasının session'ı, olmayan session, expired exp, NPC reddedilir |
| Sıralı ön koşul | İkinci/üçüncü modül, başka alan ve draft başarıyla açılamaz |
| Sunucu attempt kimliği | Start paralelliğinde aynı açık attempt, gizli rubrik alanı olmayan projection |
| Uydurma/yabancı attempt ve yanlış cevap | Kanıt/source/hak/XP yok; attempt terminaldir |
| Replay ve yarış | İki paralel doğru submit tek kanıt ve tek claim; aynı sonuç tekrar döner |
| İki varyant | Yanlış ilk varyanttan sonra sunucunun diğer varyantı; başarı sonrası yeni start aynı kanıtı döndürür, yeni kaynak oluşmaz |
| 12 modül / 24 tanım | Dört sıralı yol tamamlanır; 24 saklı rubriğin tamamı geçerli/geçersiz yanıtla DB değerlendiricisinde sınanır |
| Eski taslak/rezervasyon | Gerçekten stage edilmiş eski draft önceki modülü açmaz; yeni başarılı değerlendirme aynı claim'i kullanır, eski hash değişmez |
| Sürüm koruması | Yeni revision eklenince eski attempt eski tanımla sonuçlanır; tanım UPDATE reddi |
| Transaction rollback | Kabul edilmiş sonuç/source/proof/XP için sıfır yarım yazma |
| Eski XP namespace'i | Çakışma kapalı ret; ikinci claim/proof/sonuç oluşmaz |
| Key çıkışı / kayıt şeması | Gizli alan, null ID ve yanlış public soru şekli reddi; rol tablolara erişemez |
| Audit | Bağımsız SQL yeniden hesaplaması her evidence hash'ini doğrular |
| Assessment iptali | Outstanding eski soru reddi; uygun başka varyant penaltiesiz açılır |
| Teknik attempt expiry | Yeni başarılı sonuç/source yok; yeni attempt açılabilir |
| Runtime iptal yarışı | Gerçekten lock bekleyen mutasyon iptalden sonra atomik ret |
| Immutable evidence / revoke | Silme/truncate/yeniden kullanım yok; revoked başarı bağımlı yolu açamaz |
| Değişen erişim | Üyelik, hesap banı/silme, session ve oyun yaptırımı; kilitten sonra yeniden kontrol |
| Eski oyun/NPC/ekonomi | Populated NPC, cüzdan, kasa, aidat/oy/seçim/sohbet, roller, cron fixture ve XP tabloları count+hash eşit |

`npm run test:xp-deferred` önceki **33 grubun tamamını korur**, sonunda yeni
`trusted-learning-upgrade.mjs` iki grup ekler (toplam **35**). İlk 16 migration'la
gerçekten oluşturulmuş **XP>0 oyuncular, ödenmiş makbuzlar, bekleyen haklar, eski
140 XP geçişleri ve yeni birleşik ilerleme olayları** bulunan DB'ye yeni migration
rollback/commit uygulanır. Bütün eski row/hash ve function/ACL aynı kalır; A1
uzlaştırması bütün player/NPC aktörlerinde geçer; eski kayıtlar yeni öğrenme kanıtına
dönüşmez ve bu DB adında öğrenme açılmaz. Eski XP fonksiyonları/korumaları değişmez.

## Diğer regresyonlar

| Komut / kapsam | Sonuç |
|---|---|
| `npm test` | 108/108 (101 önceki + 7 yeni kaynak/Auth sözleşmesi grubu) |
| `test:ui`, `test:learning-ui`, `build` | Başarılı; üretim UI ve fixture strict tipleri korunur |
| `test:sql`, `v02`, `rbac`, `advanced` | 11 / 24 / 14 / 15 grup başarılı |
| `test:a1`, `a1-player`, `a1-npc` | 15 / 11 / 15 grup başarılı |
| `test:a2`, `a2-npc`, `learning` | 11 / 11 / 17 grup başarılı |
| `test:xp`, `xp-level`, `xp-deferred` | 29 / 39 / **35** grup başarılı (ortak kontroller dahil) |
| Çevrimdışı araştırma | 70/70 |
| d/1 Chromium `--verify-only` | 320/390/768/1440, açık/koyu, 24 önizleme sorusu ve 40 mevcut PNG'nin yakalama/piksel kontrolü; dosyalar yeniden yazılmaz |
| Tam eski `test:db` | `work/local-status.json` olmadığı için engelli; yeni Auth testi bunu tam stack/MFA/Realtime kabulüne dönüştürmez |

CI database işinde eski paketlere ek server ve gerçek Auth HTTP adımları vardır.
PR açıklamasında kesin head CI bağlantısı verilir; Pages deploy koşulları değişmez,
taslak PR birleştirilmez. Eski migration'lar, frontend, d/1 cevap fixture'ı ve sanat
varlıkları byte bazında tabanla karşılaştırılır. Üretim build'i tabanın ayrı build'iyle
aynıdır; `server/` veya yeni DB tanımları frontend paketine dahil değildir.

[Makinece okunabilir koruma özeti](A2_2D2_VERIFICATION.json): 16 eski migration ve
amaçlı README/AGENTS/package/CI/test genişletmesi dışındaki 532 eski dosya aynı;
ayrı taban build ile üretim `dist/` içindeki 30 dosyanın SHA-256 değerleri aynıdır.

## Açık kabul ve kararlar

- Gerçek üretim içerik/cevap onayı **yok**; test oracle'ları eğitim açısından doğru
  üretim rubriği değildir. Sunucu algoritmasının çalışması içerik kalitesi kabulü değildir.
- Hosted asimetrik signing-key rotasyonu, gerçek Edge/pooler/secret kurulumu, yük/
  kötüye kullanım/terminal audit retention ve fiziksel cihaz kabulü yapılmadı.
- Öğrenme HTTP handler'ı, gerçek UI bağlantısı, PostgREST, MFA ve Realtime uçtan
  uca kabulü yok. D1 demo başarısı hâlâ gerçek kanıt değildir.
- d/3 kaynak namespace/provenance köprüsü ve tam 0–3 içerik yolu ayrı inceleme ister.
  XP runtime, entitlement ve ödeme burada kapalıdır; hiçbir gerçek XP verilmez.
- Yeni migration'ın canlı uygulaması, backfill/seed, rollerin gerçek server login'e
  atanması, Edge deploy ve oyun aktivasyonu ayrı kullanıcı onayı gerektirir.

Mimari/sözleşme/geri alma: [A2_2D2_TRUSTED_LEARNING.md](A2_2D2_TRUSTED_LEARNING.md).
