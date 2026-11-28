# A2-2d/1 — Oynanabilir başlangıç içeriği ve yalıtılmış arayüz

Taban: `main / 0fe7a821cf8782a008b387a7bcf68e71dc05e45e` (PR #27).
Bu teslim **yalnız d/1** dilimidir. Gerçek sunucu kanıtı d/2, kitap/uygulama ile
tam seviye 0–3 yolu ve ertelenen ödeme entegrasyonu d/3, canlı öncesi kabul d/4'tür.
Birleştirmek öğrenmeyi veya XP'yi oyunculara açmaz. Canlı Supabase bağlantısı,
migration, seed, backfill, gerçek başarı/XP, cron veya yayın yapılmaz.

## Kodlanan deneyim

- `LearningCenter`: dört yetenek, sıralı modül yolu, açık/kilitli/denemesi tamam
  durumları; salt okunur örnek seviye, XP, eksik başarılar ve uygulama hakları.
- `LearningExercise`: etiketli doğal HTML seçimleri, düğmeyle kurulup düzeltilebilen
  sıralama, seçim kutularıyla eşleştirme. Sürükleme veya zamanlayıcı gerekmez.
  Yanlış cevapta açıklama, doğru cevapta **önizleme denemesi** geri bildirimi vardır.
- Mevcut 12 mantıksal içerik kodu, başlığı, sırası ve ön koşulu korunur. Her modülde
  iki senaryo vardır (24 varyant). Varyant/sunum sürümü modül kimliğini değiştirmez.
  Aynı mantıksal kod bir `Set` içinde bir kez yer alır; ikinci deneme yerel
  tamamlanma sayısını çoğaltmaz. Bu, veritabanı idempotency kanıtı değildir.
- Bir deneme sonraki modülü yalnız açık önizleme içinde açar. Yenileme, oturumdan
  çıkış veya bu önizlemeden ayrılma deneme durumunu sıfırlar. Sunucuya kayıt yoktur.
- Ağ hatası veya bozuk yanıt başarı sayılmaz; girilmiş cevap korunur. Uçuş hâlinde
  ikinci gönderim engellenir; bileşenden ayrılınca istek iptal edilir.
- Öğrenme yoluna dönüş ve senaryo açılışı başlığa odaklanır/kaydırır. Sıralamada
  yukarı taşıma ve çıkarma da klavyeyle çalışır. Açık/koyu renkler mevcut tokenlardan
  gelir; onaylı sanat dosyaları değişmez.

## İçerik envanteri

Her satır iki farklı soru içerir. Birinci modül için asgari yetenek şartı yoktur;
ikinci/üçüncü, aynı yetenekteki önceki modülün denemesinden sonra açılır.

| Yetenek | Kararlı modül kodu | Etkileşim / amaç |
|---|---|---|
| Tesisatçılık | `plumbing.starter.safe_valve` | Seçim; ilgili güvenli yerel vanayı ayırt etme |
| Tesisatçılık | `plumbing.starter.diagnostic_order` | Sıralama; güvenlik, gözlem, kontrollü test, kayıt |
| Tesisatçılık | `plumbing.starter.material_match` | Eşleştirme; bakım bulgusu ile uygun müdahale |
| İşletmecilik | `business.starter.document_match` | Eşleştirme; işlem ve belge ilişkisi |
| İşletmecilik | `business.starter.request_plan` | Sıralama; ihtiyaçtan iş planına geçiş |
| İşletmecilik | `business.starter.stock_choice` | Seçim; talep/stok farkını hesaplama |
| Temel Öğreticilik | `basic_teaching.starter.observable_goal` | Seçim; gözlenebilir öğrenme hedefi |
| Temel Öğreticilik | `basic_teaching.starter.practice_sequence` | Sıralama; örnekten bağımsız denemeye geçiş |
| Temel Öğreticilik | `basic_teaching.starter.feedback_match` | Eşleştirme; bulguya dayalı geri bildirim |
| İleri Öğreticilik | `advanced_teaching.starter.evidence_sequence` | Sıralama; ölçüt ve kanıtla değerlendirme |
| İleri Öğreticilik | `advanced_teaching.starter.adaptation_match` | Eşleştirme; çalışmayı ihtiyaca uyarlama |
| İleri Öğreticilik | `advanced_teaching.starter.fair_criterion` | Seçim; ortak görev ölçütü ve kanıt |

İçerik onayı pedagojik/uzman incelemesi gerektirir. Özellikle tesisat senaryoları
oyun içi karar örnekleridir; gerçek hayatta tesisata müdahale yeterliliği vermez.
Öğreticilik başlangıçları da mesleki yeterlilik eşiği veya öğretmenlik hakkı açmaz.

## Üretimden yalıtım ve güven sınırı

```text
yalnız localhost:5179 test girişi
  → AppShell + LearningCenter + LearningExercise
  → enjekte edilmiş ReviewPort
  → yerel demo değerlendirici (preview-pass / preview-retry)
  → yalnız bellek içi deneme durumu

üretim main.tsx / App / navigation / api
  → yeni öğrenme ağacını İÇE AKTARMAZ
  → gerçek Supabase / XP / kanıt yolu EKLENMEZ
```

`src/learning/content.ts` yalnız oyuncuya sunulan soru, seçenek, amaç ve ön koşulu
içerir. Doğru cevap veya değerlendirme anahtarı içermez. Seçenek kimlikleri doğru
sıra/cevap anlamını taşımayan kararlı kodlardır.

`tests/fixtures/learning-preview/evaluation-private.json` yalnız localhost test
sunucusunca okunur. Vite'in GET/raw/FS yollarında bu dosya ve eski cevap içeren
fixture'lar engellenir. Değerlendirme yanıtı doğru cevabı değil geri bildirimi döner.
**Herkese açık Git repository'sindeki bu fixture gizli bir üretim cevap anahtarı
değildir.** İncelenebilir ve otomasyona elverişlidir; gerçek güvenilir öğrenme kanıtı
sayılmaz. Dosyayı src/public içine taşımayın veya istemciye içe aktarmayın.

`tools/learning-review-evaluator.mjs` yalnız içerik kimliği/sürümü ve yanıtı demo
anahtarıyla karşılaştırır. Gerçek kimlik, üyelik, yaptırım, deneme kimliği, tamamlanma
tekilliği veya XP kaynağı doğrulamaz; d/2 işlemi değildir. `ReviewPort` varsayılan
üretim adaptörü taşımaz. UI'nın `preview-pass` sonucu hiçbir XP fonksiyonunu
çağıramaz; sunucu yetkisi olamaz. İstemcideki kilitler de yetki sınırı sayılmaz.

Yerel sunucu gerçek `src/api.ts` yerine mevcut sentetik navigasyon API'sini bağlar.
Uzak font isteği kaldırılır. Chromium testi localhost dışındaki her isteği engeller
ve **sıfır uzak istek** koşulunu denetler. Yerel sunucuyu ağa/üretime açmayın.

## İlerleme ve ödül sunumu

`initial`, `pending`, `paid`, `level3` sabit örnekleri ayrı incelenebilir.
Deneme yanıtları bu örneklerin XP, seviye veya ödül değerlerini değiştirmez.

- Örnek faaliyet başarısı, hak edilen, bekleyen ve ödenen miktar ayrı alanlardır.
- `pending`: alanın o günkü örnek ödemesi 60/70, genel 60/110; tam 32 XP ödülü
  sığmadığı için 0 ödenmiş / 32 bekleyen gösterilir. Hiçbir ödeme hesaplanmaz.
- `paid`: ayrı bir ödeme durumunun örneğidir; bekleyen örneğe gerçek gün geçişi
  veya ödeme işleyicisi bağlanmaz.
- `level3`: 142 XP / üç başlangıç başarısının salt okunur görünümüdür. Bu görüntü,
  bu PR'da 142 XP'ye ulaşan uçtan uca gerçek yolun çalıştığı anlamına gelmez.
- 110/70 XP, 2/gün ve haftada açılmış hak/7 bilgileri önceki onaylı politikadan
  sunulur; hak tüketimi, takvim hesabı ve XP/seviye yazması yapılmaz.

Üç başlangıç modülü yalnız 96 XP eder. Kullanıcının önerdiği yönlendirmeli
`12+96+16+18=142` ve yönlendirmesiz `96+16+36=148` yolları **d/3 kapsamıdır**.
Bu PR kitap, yönlendirme veya uygulama için sahte çalışan düğmeler eklemez.
Gerçek işleyen 0–3 yolu ve kalıcı ilerleme kabulü henüz yapılmamıştır.

## Yerleşim ve dosyalar

| Dosya/grup | Sorumluluk |
|---|---|
| `src/learning/{model,content,catalog}.ts` | Sunum tipleri, 12 modül / 24 soru, ön koşul yardımcısı |
| `src/components/learning/{LearningCenter,LearningExercise}.tsx` | Üretimde mount edilmeyen tekrar kullanılabilir bileşenler |
| `src/styles/learning-preview.css` | Yalnız bu bileşen ağacından içe aktarılan stiller |
| `tests/fixtures/learning-preview/{entry.tsx,index.html,progress.ts}` | Gerçek AppShell içinde test girişi ve açıkça etiketli örnekler |
| `tests/fixtures/learning-preview/evaluation-private.json` | Tarayıcıya servis edilmeyen demo anahtarları |
| `tools/{serve-learning-preview,learning-review-evaluator}.mjs` | Localhost yalıtılmış sunucu ve yetkisiz demo değerlendirme |
| `tests/learning-preview{.test,-ui}.mjs` | Kaynak/içerik ve SSR kontrolleri |
| `tsconfig.learning-preview.json` | Mevcut strict TS ayarlarıyla fixture girişinin de tip denetimi |
| `tools/check-learning-preview.py` | Gerçek Chromium davranış + piksel + taşma kontrolü |
| `docs/design/learning-preview/` | Yeni görüntüler ve Chromium kontrol raporu |

Gerçek üretim navigasyonu değiştirilmez. `Dairem → Yetenekler` yalnız yerel test
girişinde görünür; dört ana sekme aynıdır. Mevcut Daire/İşler/Cüzdan bağlantıları
aynı uygulamanın sentetik API'li sürümüne gider. `Bugün` kartı bu dilimde eklenmez;
gerçek üretim entegrasyonundan önce güvenlik incelemesi beklenir.

## Tekrar üretme (mevcut bulut test ortamında)

```sh
npm test
npm run test:ui
npm run test:learning-ui
npm run build
# Ayrı terminal; yalnız 127.0.0.1:5179 dinler:
node tools/serve-learning-preview.mjs
# Mevcut Chromium, Python Playwright ve Pillow ortamını kullanır:
npm run test:learning-browser
# Kanıt dosyalarını değiştirmeden tekrar kontrol:
python3 tools/check-learning-preview.py --verify-only
```

İnceleme adresi: `http://127.0.0.1:5179/apartman-online/#/dairem/yetenekler/plumbing`.
`?preview=pending`, `paid`, `level3`, `error`, `loading` veya görünümdeki
“İnceleme seçenekleri” örnek durumları açar. Bu localhost adresi canlı oyun değildir.
Kullanıcının bilgisayarına kurulum gerekmez; rapor ve PR görüntüleri inceleme içindir.

CI'a yalnız ek `test:learning-ui` kontrolü eklenir; mevcut PR deploy engeli ve
Pages yayın koşulları değişmez. Yeni paket veya bağımlılık yoktur.

### Son doğrulama

| Kontrol | Yerel sonuç |
|---|---|
| `npm test` | 101/101 (önceki 95 + 6 yeni içerik/sınır kontrolü) |
| `npm run test:ui` | Başarılı, mevcut statik React regresyonu |
| `npm run test:learning-ui` | Başarılı; fixture dahil strict TS, dört örnek durum, 24 görev |
| `npm run build` | Başarılı; üretim çıktısı taban build ile aynı |
| `test:sql / v02 / rbac / advanced` | 11 / 24 / 14 / 15 PostgreSQL grubu başarılı |
| `test:a1 / a1-player / a1-npc` | 15 / 11 / 15 PostgreSQL grubu başarılı |
| `test:a2 / a2-npc / learning` | 11 / 11 / 17 PostgreSQL grubu başarılı |
| `test:xp / xp-level / xp-deferred` | 29 / 39 / 33 PostgreSQL grubu başarılı (ortak regresyonlar dahil) |
| Çevrimdışı araştırma testleri | 70/70 |
| PNG boş-görsel kontrol testleri | 6/6 |
| Mevcut navigasyon, sosyal dünya, ayarlar Chromium betikleri | Üçü de `--verify-only` başarılı; tarihsel görüntüler değişmedi |
| `test:db` | Çalıştırılamadı; aşağıdaki disposable Supabase eksikliği |

13 PostgreSQL paketi yalnız sabit localhost disposable sunucuda, sırayla çalıştı.
Eski 16 migration dahil 473 mevcut dosya (bu PR'ın README, AGENTS, package ve CI düzenlemeleri dışında) tabanla byte bazında aynıdır. Üretim
`dist/` dizininin 30 dosyası, ayrı dizinde derlenen tabanın SHA-256 değerleriyle
aynıdır; yeni UI/içerik/stiller üretim paketine girmemiştir. Yeni bağımlılık yoktur.

[40 gerçek Chromium görüntüsü ve kontrol raporları](../design/learning-preview/README.md):
390/1440 açık-koyu ekran kanıtları; 320/768 dahil taşma ve etkileşim matrisi.

Chromium matrisi 320/390/768/1440, açık/koyu; 24 senaryo, yanlış/doğru geri bildirim,
sıralama düzeltme, ön koşul, varyant, tekrar, bozuk/ağ yanıtı, gönderim çakışması,
ayrılmada istek iptali, odak, hash geçmişi ve sıfır uzak istek içerir. PNG'ler DOM
görünürlüğü yanında görüntü ve metin bölgesi piksel kontrolünden geçer.

`npm run test:db` tam disposable Supabase gerektirir; `work/local-status.json`
olmadığında çalışamaz. Plain PostgreSQL regresyonu bu eksikliği kapatmış sayılmaz.
Gerçek Supabase Auth/MFA/Realtime, gerçek iki cihaz, oturumlar arası kalıcılık,
ban/üyelik kaybında güvenilir değerlendirme ve kalıcı başarı d/1'de test edilmez.

## Kalan işler, riskler ve geri alma

1. İçerik/soru çeşitliliği ve mobil kullanılabilirlik için kullanıcı onayı gerekir.
   İki varyant otomasyona direnç veya kalıcı öğrenme kanıtı değildir.
2. d/2: gerçek oturumdan kimlik; kapalı cevap saklama/erişim, sunucu deneme sözleşmesi,
   sürüm ve ön koşul denetimi, ban/üyelik yeniden kontrolü, replay/eşzamanlılık ve
   sonlu içerik kimliği güvenliği ayrıca incelenmelidir. Genel XP RPC'si açılamaz.
3. d/3: her alanda iki kitap + iki farklı uygulama, ayrı bir kez yönlendirme,
   doğrulanmış kaynak/claim ve bekleyen ödül projeksiyonu. A2-2c atomik defterine
   bağlanmadan hiçbir UI başarısı XP hakkı sayılmamalıdır.
4. Örnek görünüm gerçek seviye/ödeme hesaplayıcısı değildir; entegrasyonda ayrı,
   sınırlı oyuncu projeksiyonu ve güvenilir adaptör gerekecektir. Diğer oyuncunun
   yetenek/XP/özel verisi sosyal profillere taşınmamalıdır.
5. Fiziksel cihaz, ekran okuyucu ve gerçek Auth/MFA/Realtime kabulü ayrıca gerekir.

Geri alma: bu PR commit'ini geri almak yeterlidir. Yeni veritabanı yazısı, migration,
kalıcı ilerleme veya gerçek kullanıcı verisi olmadığından veri telafisi gerekmez.
Taslak PR birleştirilmez ve yayımlanmaz; sonraki dilim otomatik başlamaz.
