# Karakter ve daire envanteri — iki aşamalı teslim

**Kontrollü hazırlık güncellemesi (30 Kasım):** #35 onayla `5ea6c3b` üzerinden main'e birleştirildi; #36 hedefi main olarak güncellendi ve açık/taslak kaldı. Aşağıdaki önceki kabul kayıtları tarihsel kanıttır. Güncel yedekleme, telafi ve manuel Pages kilidi [INVENTORY_ROLLOUT_PLAN.md](INVENTORY_ROLLOUT_PLAN.md) içindedir. Canlı migration/yayın yapılmadı.


29 Kasım 2026. Bu belge geliştirme/izole kabul sonucudur; canlı migration veya yayın onayı değildir.

## Başlangıç ve bağımlılık

Ana dal `b97ee599e23254b6586f60deff91845839f5107f` (PR #34) incelendi. Kullanıcı, kitap/öğrenme hatalarının PR #33/#34 öncesindeki sürümde olduğunu doğruladı. Kök neden ve sekiz PostgreSQL kabul grubu [Aşama 1 belgesinde](BOOK_LEARNING_ACCEPTANCE.md). İlk PR #35, mevcut düzeltmeleri yeniden yazmadan korur.

Aşama 2 dalı `feat/inventory-capacity-integrity-20261129`, Aşama 1 dalı üzerine kuruludur. İkinci taslak PR'ın tabanı #35'in dalıdır; #35 birleştirildikten sonra taban `main` yapılmalıdır. İki PR da kullanıcı onayı olmadan birleştirilmez.

## Mimari ve kanonik kayıtlar

Yeni `20261129214827_inventory_capacity_integrity.sql` mevcut 22 migration üzerine eklenir; eski dosyaların SHA-256 manifesti kaynak testinde doğrulanır. CLI `migration new` ile oluşturuldu. CLI'nin UTC dosya adı mevcut aynı gün 21:00 tarihli dosyadan önce sıralandığı için yeni dosyanın adı Türkiye saatindeki 21:48:27 ile düzeltildi. Önceki dosyalar yeniden adlandırılmadı.

| Kavram | Kaynak ve kural |
|---|---|
| Satın alma lisansı | Mevcut `timed_library` + aynı oyuncunun gerçek `wallet_transactions` ödeme kaydı; 30 OP bir kez |
| Eşya | Mevcut `inventory_items`; aynı ID/sahip/SKU/edinme zamanı; ek `quantity`, `container_id`, `last_move_request` |
| Tür/katalog | Mevcut `inventory_catalog`, yeni `inventory_types`; kitap-yetenek FK ve tek kitap türü/yetenek |
| Kapasite | Yeni `inventory_capacity_settings`: karakter 10, daire 50; pozitif tam sayı |
| Yer | Yeni `inventory_containers`: aktör başına bir karakter/bir daire; daire konteyneri gerçek `apartments.id` kaydına bağlı |
| Aktarım defteri | Mevcut `inventory_moves`; tek request UUID, kaynak/hedef, istenen/gerçek adet, ağırlık, önce/sonra ve sonuç eşyası |
| Yetenek/XP | Eski `actor_skills`, kaynak claim'i ve makbuz zinciri; ikinci XP veya OP bakiyesi yok |

Kullanılan kapasite **Σ(katalog birim ağırlığı × sahip olunan adet)**. Kitap 1, küçük araç 2, tamir takımı 3 birimdir. Araçlar yalnız katalog tanımıdır; migration hiç kimseye araç vermez ve çalışmayan “Kullan” düğmesi sunulmaz.

Kitap lisansı ile fiziksel konumu farklı kavramlardır; bağımsız değişen iki sahiplik kaynağı değildir: kitap eklemek geçerli ödeme/lisans gerektirir, tek kitap index'i ikinci kopyayı engeller, konum değişimi lisansı değiştirmez. Bu sürümde kitap adedi 1; ileride ticaret için ayrı onaylı geçiş gerekir.

## Sunucu işlemleri ve güvenlik

- Eski `inventory_v1_snapshot` ve üç argümanlı `inventory_v1_move` korunur. Kısmi adet için `inventory_v2_move(request_id,item_id,to_location,quantity)` eklenir. Kimlik, ağırlık, kapasite veya fiyat istemciden kabul edilmez.
- Public fonksiyonlar SECURITY INVOKER; private dar çağrı kabukları SECURITY DEFINER, boş `search_path`. `inventory_actor` mevcut `auth.uid`/JWT/session, gerçek aktör, üyelik ve yaptırım denetimlerini kullanır. Core fonksiyonlar API rollerine açılmaz.
- Altı private tabloda RLS ve API rollerine kapalı GRANT. `service_role` da doğrudan eşya yazamaz veya yeni transfer RPC'sini çalıştıramaz. Sahip yapılandırma değişiklikleri de aynı kapasite kontrollerinden geçer.
- Kilit sırası: mevcut XP runtime advisory kilidi → `timed_context` building/üyelik/yaptırım/actor sırası → envanter/katalog/eşya satırları. Yapılandırma yazmaları BEFORE STATEMENT runtime kilidini alır; kapasite/weight değişikliği ile eşzamanlı aktarım seri hâle gelir. Bu ilk sürümde dünya çapındaki mevcut runtime kilidi yoğun kullanımda darboğaz olabilir; yeni bir kilit modeli kendiliğinden eklenmedi.
- Satın alma aynı transaction içinde lisans+ödeme+fiziksel kitap oluşturur. Karakter doluysa hata tüm OP/lisans işlemini geri alır; kitap sessizce daireye gönderilmez.
- Tam aktarım aynı eşya ID'sini korur. Kısmi aktarım pozitif kaynak miktarını azaltıp hedefte aynı SKU/edinme zamanı ile sonuç kaydı oluşturur; toplam adet/ağırlık korunur. Audit FK ve deferred completion constraint'i owner kabuğu içinde doğrulanır. Aynı request/payload eski sonucu döndürür, farklı payload reddedilir.
- Tamamlanmamış aktif okuma sırasında kitap taşınamaz. Vadesi geçmiş okuma önce eski güvenilir finalizer ile sonuçlandırılır, sonra aktarılabilir. Doğrudan okuma RPC'si de fiziksel kitap ve güncel daire erişimini kontrol eder. Süre/XP/verim hesabı değiştirilmedi, cron eklenmedi.
- Daire değişince eski konteyner yeni daireye taşınmaz veya başka oyuncuya açılmaz. Yetkili veri koruma/handover incelemesine kadar erişim kapalıdır. Otomatik silme/yeniden sahiplenme yoktur.
- Defter ve konteyner kimlikleri değişmez; eşya silme/TRUNCATE ve audit güncelleme/silme reddedilir. Eşya kullanım/ekonomi/personel için yeni yetki eklenmez.

## Mevcut verilerin geçişi

İzole, dolu veritabanında eski kitap/okuma/XP/ekonomi/seçim/mesaj/personel tablolarının sayıları ve içerik hash'leri migration öncesi/sonrası karşılaştırıldı. Eski eşya ID/konum/edinme zamanı ve eski aktarım satırlarının özgün alanları korundu. Eski hareketlerde yeni ayrıntı sütunları NULL kalır; geçmiş yeniden yazılmaz.

`inventory_reconcile_books()` yalnız doğrulanmış ücretli lisansı olup fiziksel kitabı eksik kaydı onarır; yeni OP veya XP vermez, tekrarında 0 kayıt üretir. Gerçek oyuncu backfill'i canlıda çalıştırılmadı. Sahiplik kanıtı yanlışsa, oyuncu artık sakin değilse veya eski konum kapasiteyi aşıyorsa migration **tamamen geri alınır**. Eşya silme, otomatik kapasite artırma ve taşan eşyayı gizli depoya gönderme yapılmaz. Üç rollback senaryosunda eski şema/fonksiyon/kayıt hash'leri de korundu.

Başlangıçta yapılan canlı kontrol yalnız salt okunur metadata/aggregate sorgulardı; #35 belgesi kapsamı kaydeder. Bu envanter migration'ı canlıya uygulanmadı. Mevcut Auth Advisor uyarısı (leaked-password protection kapalı) bu değişiklikle ilgili değildir ve Auth ayarı değiştirilmedi.

## Arayüz

Dört ana sekme korunur. `#/profilim/envanter` karakter, `#/dairem/envanter` daire, `#/dairem/kutuphane` kitapçı yollarıdır. Ağırlık/adet, iki kapasite çubuğu, kitap ilerlemesi, konum ve kısmi aktarım gösterilir. Kitapçı sahiplik/okuma/konum bilgisini aynı sunucu kaynaklarından türetir; envanter bağlantısı kitabın gerçek konumuna gider.

Sunucu saatli kalan süre ekran açıkken azalır; vade dolunca, görünür olunca veya geri dönünce güvenilir snapshot sonuçlandırmayı denetler. Aktif kitabın taşıma düğmesi hem istemcide hem veritabanında kapalıdır. Hatalı/eski RPC cevabı doğrulanmadan başarı bildirimi verilmez; yeni işlem yerine durum yenileme istenir.

## Testler ve tekrar üretme

Mevcut localhost:55432 disposable PostgreSQL altyapısı kullanılır; hosted hedef kabul edilmez. Yeni bağımlılık yoktur.

```sh
npm test
npm run test:ui
npm run test:learning-ui
npm run test:timed-ui
npm run test:inventory-ui
npm run build
npm run test:books
npm run test:inventory
npm run test:inventory-auth
# Bütün eski SQL/A1/A2/XP/timed/learning-server paketleri CI'da sırayla çalışır.
# Görsel fixture için yukarıdaki DB testleri bittikten sonra:
npm run preview:inventory
# İkinci terminal, yeni başlatılmış fixture üzerinde bir kez:
npm run test:inventory-browser
```

`test:inventory`: 13 gerçek PostgreSQL grubu + 3 migration hata/rollback grubu. İki cihaz, paralel kapasite/replay, tam/kısmi aktarım, aktif okuma, satın alma rollback, audit atomikliği, GRANT/RLS, eski kayıt koruma ve yapılandırma yarışı kapsamındadır. SQL'deki oturum context'i sentetiktir.

`test:inventory-auth`: mevcut 12 güvenilir değerlendirme + 6 süreli öğrenme + 5 envanter grubu; gerçek disposable GoTrue HTTP `getClaims/getUser`, giriş/çıkış/iki oturum/iptal kullanır. Son mutasyon, doğrulanmış kimlikle **test SQL köprüsünde** gerçek authenticated rol/RPC/transaction olarak çalışır. Bu sonuç tam yerel Supabase/PostgREST, hosted Auth, MFA veya Realtime kabulü değildir. `test:db` tam yerel Supabase `work/local-status.json` altyapısı bulunmadığı için engellidir; canlı ortama yönlendirilmedi.

Chromium: 320/390/768/1440, açık/koyu tema, büyük yazı/kompakt/hareket azaltma, klavye odağı, gerçek UI tam/kısmi transfer, çevrimdışı okuma, kitapçı/yetenek tutarlılığı ve bozuk yanıt kontrolü. [Görsel kanıt ve rapor](design/inventory/README.md). Tarayıcıdaki Auth ve oyun kabuğu sentetik, envanter işlemleri gerçek disposable PostgreSQL'dir. Yalnız bir fiziksel cihazın hareket azaltma deneyimi manuel kabulde kalır.

Önizleme, upgrade testinin güvenli whitelist'indeki aynı `apartman_timed_preview` adını kullanır: **birlikte çalıştırılmaz**. Mevcut veritabanı varsa her ikisi de oluşturmadan durur; bilinmeyen DB'yi silmez. Fixture normal kapanışta yalnız kendisinin oluşturduğu DB'yi temizler. İlk eşzamanlı çalışma bu nedenle güvenle reddedildi; önizleme kapatılıp upgrade grupları başarıyla tekrarlandı.

## Yayın, telafi ve kalan işler

1. Kullanıcı #35 ve buna bağımlı envanter PR'ını inceler; otomatik birleştirme yoktur.
2. Ayrı canlı onayından önce hedef/history/22 migration hash'i, sahiplik ödeme kanıtları, güncel daireler ve her iki konumdaki toplam ağırlık salt okunur denetlenir; snapshot/geri yükleme planı alınır. Eski migration'lar yeniden uygulanmaz.
3. Yeni migration tek transaction ile, kısa lock_timeout ve trafik gözetimiyle uygulanır. DDL tablo kilitleri kısa süre yazmaları/okumaları bekletebilir. Otomatik retry/force yoktur; tutarsızlıkta durup inceleme gerekir.
4. DB önce gelir; v2 frontend eski DTO'yu kapalı reddeder. Yeni backend eski v1 tam aktarım API'sini destekler. Sonra ayrı yayın onayı ve gerçek oturum/yenileme/iki cihaz/kullanıcı izolasyonu kabulü gerekir.
5. Commit edilmeden hata bütün migration'ı geri alır. Commit sonrası eski migration silme veya DROP ile geri dönüş yapılmaz. Önceki frontend'e dönülebilir; 10/50 backend kontrolleri korunur. Hatalı aktarım için geçmişi silmeden yeni request ile ters aktarım yapılır; hedef kapasitesi ve aktif okuma kuralları yine geçerlidir. Başarılı satın alma için onaysız OP iadesi veya kitap silme eklenmedi.

Kalan sınırlar: araçların gerçek kullanımı/satışı, ticaret, birden çok kitap kopyası, daire devri ve ortak envanter kapsam dışıdır. Harici personel kapasite ayarlama arayüzü eklenmedi; yalnız güvenilir DB sahibi ve sunucu kontrolleri vardır. Gerçek hosted Auth/MFA/Realtime ve tam PostgREST kabulü yayın öncesi ayrıca yapılmalıdır.

## İlk teslimin tarihsel sonuç kaydı

- Kaynak: **124/124 başarılı**; UI, learning UI, timed UI ve inventory UI başarılı; TypeScript/Vite build başarılı.
- SQL paketleri: `test:sql`, `test:v02`, `test:rbac`, `test:advanced`, `test:a1`, `test:a1-player`, `test:a1-npc`, `test:a2`, `test:a2-npc`, `test:learning`, `test:xp`, `test:xp-level`, `test:xp-deferred`, `test:timed`, `test:books`, `test:inventory`, `test:learning-server` başarılı.
- Yerel gerçek Auth HTTP + SQL köprüsü: **23 kontrol grubu** başarılı. Güncel beş envanter grubunun yanında önceki 18 grup da korundu.
- Chromium: yedi davranış grubu; dört genişlik, iki tema; 27 gerçek PNG. Uzak istek ve JavaScript hatası yok. PNG'ler sentetik isimli izole fixture'a aittir.
- `test:db`: **çalıştırılamadı**, `work/local-status.json` eksik. Tam yerel Supabase/PostgREST ve canlı Auth/MFA/Realtime kabulü yapılmadı. Önceki başarılı paketlerin yerine bu testi başarılı saymıyoruz.

## Son yayın öncesi kabul

Önceki `test:db` engeli giderildi: gerçek yerel Auth/PostgREST/Realtime ile13 temel ve8 envanter/MFA HTTP grubu geçti. SQL köprüsü ve sentetik tarayıcı testleri geriye dönük gerçek protokol testi sayılmadı. Güncel PR değerlendirmesi, salt okunur canlı ön kontrol ve güvenli yayın sırası [INVENTORY_PRE_RELEASE.md](INVENTORY_PRE_RELEASE.md) içindedir.
