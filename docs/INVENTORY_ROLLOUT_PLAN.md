# Envanter23 — kontrollü canlı geçiş planı

30 Kasım 2026. **Hazırlık belgesidir; canlı işlem onayı değildir.** Yedek alınmış, geri yüklenmiş veya migration uygulanmış gibi raporlanmaz.

## Tamamlanan GitHub işlemleri

- PR #35 taslaktan çıkarıldı ve onaylanan `44fe08c` başından **merge commit** yöntemiyle `main` dalına birleştirildi: `5ea6c3bbb8f35c0ee4a65869bdbf4488af75feb7`.
- Main push'unun izinsiz Pages yayınına yol açmaması için mevcut workflow önce geçici olarak durduruldu. Birleştirme sırasında bu commit için workflow/deploy çalışması oluşmadığı doğrulandı. Workflow sonra yeniden etkinleştirildi; geçmiş push yeniden yayımlanmadı.
- PR #36 hedefi `main` oldu; bu main güncellemesi geliştirme dalına taşındı. #35'in dosyaları #36 diff'inde yeniden geliştirme olarak görünmez. PR #36 taslak ve açık kalır; birleştirilmez.
- Yeni yayın kapısı bu PR içindedir. PR #36'nın ileride main'e birleştirilmesi yalnız testleri başlatır; **otomatik Pages yükleme/deploy yoktur**.

## Onaylanacak tek migration

| Alan | Değer |
|---|---|
| Canlı proje | `rmoytuncahutqurttknt` |
| Sürüm | `20261129214827` |
| Dosya | `supabase/migrations/20261129214827_inventory_capacity_integrity.sql` |
| SHA-256 | `5649147381e49f69af3090cb077777a46365df9dad973774ef8e4d30d0b38fea` |
| Beklenen önceki geçmiş | İlk22 migration; sonuncu `20261129210000` |

Eski dosyalar değiştirilmez, staging SQL çalıştırılmaz, önceki migration'lar tekrarlanmaz. Yeni SQL'in bu hazırlık sırasında içeriği değiştirilmedi. Hedefte yeni sürüm zaten varsa kör tekrar yapılmaz; history ve gerçek şema ayrıca uzlaştırılır.

## GO / NO-GO sırası

1. Kullanıcı canlı migration/yedekleme kapsamını ayrıca onaylar. Şimdilik burada durulur.
2. Hedef/history/dosya hash'i tekrar doğrulanır. Erişimi doğrulanmış özel bağlantı ve güvenli yedek hedefi hazır olur; parola chat/komut argümanı/GitHub'a yazılmaz.
3. Tutarlı, şifreli yedek alınır; bütünlük manifesti hazırlanır; **aynı yedeğin izole geri yükleme provası başarıyla tamamlanır**. Bu kanıt yoksa NO-GO.
4. Migration ön kontrolü yeniden READ ONLY çalışır; mevcut borç/XP/ödeme/eşya/üyelik tutarsızlığında NO-GO. Aktif okuma ve seçim tarihleri değiştirilmez.
5. Yalnız onaylı tek yeni migration güvenilir owner bağlantısıyla, transaction ve hata halinde rollback korumasıyla uygulanır. CI/Pages bunu çalıştırmaz.
6. Şema/RLS/GRANT/RPC erişimi, eski kayıtlar ve yeni kapasite ilişkileri doğrulanır. Şüphede yayın kapalı kalır.
7. Kontrol başarılıysa ancak o zaman repo yöneticisi aşağıdaki doğrulama işaretlerini kaydeder. Bu adım için de verilen onay kapsamı kontrol edilir.
8. PR #36'nın birleştirilmesi ve Pages yayını ayrıca onaylanır. Onaylı tam main SHA ile manuel yayın başlatılır. Merge tek başına yayın değildir.

## Güvenli yedekleme

Supabase Free için kullanılabilir otomatik yedek/PITR varmış gibi davranılmaz; ücretli plan veya yeni cloud projesi açılmaz. [Resmî yedek/restore rehberi](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) ve [Platformdan izole ortama restore](https://supabase.com/docs/guides/self-hosting/restore-from-platform) esas alınır.

**Gerekli erişim:** Owner'ın güvenli kanaldan sağladığı doğrudan veya session-pooler bağlantısı (transaction pooler değil), PostgreSQL17 uyumlu dump araçları ve sahibin erişebildiği özel/şifreli yedek deposu. Bağlı MCP'nin SELECT erişimi, bu bağlantı veya geri yüklenebilir yedek bulunduğunu kanıtlamaz. Bu hazırlıkta DB parolası istenmedi, gerçek dump alınmadı.

- Yedek işlemi bulut geliştirme ortamında yapılabilir; kullanıcının bilgisayarına kurulum gerekmez. Bağlantı PGSERVICEFILE/PGPASSFILE gibi0600 dosya veya mevcut güvenli secret bağlamıyla sağlanır; SSL doğrulaması kapatılmaz. `set -x`, URI içinde parola ve CI loglarına dump yoktur.
- Tek tutarlı PostgreSQL snapshot'ından `public`, `private`, `auth` ve `supabase_migrations` verileri alınır. UUID/FK, tüm cüzdan/aidat/kasa defterleri, XP claim/makbuz/geçişleri, kitap/okuma/eşya/hareketleri, seçim/oy/görevler, mesaj/engel/şikâyetler ve personel kayıtları dahildir.
- Roller/GRANT/owner, fonksiyon/trigger/RLS tanımları, extension ve cron/publication metadatası ayrıca kaydedilir. İlgili schema bağımlılıkları eksik bırakılmaz. CLI'nin Supabase internal filtreleri incelenir; özellikle Auth ve private içerik arşivde gerçekten var mı doğrulanır.
- Yetkili operatör, tek snapshot sağlayan PostgreSQL custom-format dump ve seçilen şemaların restore uyumluluğunu kullanabilir. Native dump managed owner/internal nesneler içerdiğinden doğrudan canlıya restore komutu değildir. Alternatif CLI roles/schema/data çıktıları kullanılacaksa tutarlı snapshot/paylaşılan export snapshot veya kontrollü bakım penceresi gerekir; üç bağımsız komutun aynı ana ait olduğu varsayılmaz.
- Dump önce kısıtlı geçici dizine yazılır, şifreli arşive alınır; plaintext geçiciler kaldırılır. Şifreleme anahtarı yedekten ayrı, sahibin mevcut güvenli saklamasında kalır. Sadece şifreli dosyanın SHA-256, boyut, tarih ve kapsam manifesti rapora girer. Yedek SQL'i, Auth hash/MFA sırları, parolalar ve gerçek kullanıcı satırları public repo/Actions artifact'ına girmez. `.gitignore` tek başına güvenlik değildir.
- `pg_restore --list`/arşiv açılabilirliği tek başına yeterli değildir. Ayrı, dış ağ/e-posta/cron/Realtime çıkışları kapalı disposable PostgreSQL17/Supabase ortamında gerçek restore yapılır. Gerekli managed roller ve extension sürümleri hazırlanır. Auth UUID ve hesap ilişkileri, nesne owner/GRANT/RLS, satır sayıları/hash'leri ve FK doğrulanır; gerçek kullanıcıyla giriş veya e-posta gönderimi yapılmaz.
- Tam restore kanıtı başarısızsa yedek geçerli sayılmaz. Uyumsuz Auth/extension sürümleri için satırları sessizce atarak başarılı restore ilan edilmez.

## Veri bütünlüğü manifesti

Yedekle aynı snapshot bağlamında en az şu grupların satır sayısı, PK kümesi ve deterministik SHA-256 özeti alınır. Hassas satırlar çıktı olarak verilmez:

| Grup | Temel kontrol |
|---|---|
| Auth/profil/sakinlik/daire | Mevcut UUID ve ilişkiler; kişi/daire tekilliği; gerçek oyuncu/bot ayrımı |
| Cüzdan/defter/aidat/kasa | Bakiye–ledger uzlaşması; dönem/source tekilliği; negatif/eksik karşı taraf yok |
| Yetenek/XP/kaynak/geçmiş | `actor_skills` ve makbuz/geçiş prefix uzlaşması; bot sabitlikleri |
| Kitap/okuma/eşya/aktarım | Lisans–30 OP kanıtı; eşya ID/konum/edinme zamanı; okuma sayısı/deadline |
| Seçim/oy/yöneticilik | Başlangıç/bitiş/sonuç/oylar değişmez; aktif görev aralığı ve çakışmazlık |
| Sosyal/personel | Mesajlar, engeller, şikâyetler, rol/kapsam/izin ve audit kayıtları korunur |

[Ön23 READ ONLY kontrol](sql/inventory-preflight.sql) tekrar çalıştırılır. Bu script eski adet1 modeline aittir. Ödeme kanıtı yanlış, üyelik eksik, konut çakışması, kapasite taşması veya yeni nesne adı çakışması varsa migration yapılmaz. Bilinmeyen veriye kitap/OP/XP uydurulmaz.

Oyuncular ve mevcut cron'lar denetim arasında veri üretebilir. İki farklı zamandaki hash farkı tek başına migration hasarı sayılmaz; değişiklikler immutable işlem kayıtlarıyla açıklanır. Sessizce veri silme/eski bakiyeyi geri yazma yoktur. Bakım modu, kullanıcı erişimi veya cron durdurma bu hazırlıkta uygulanmaz; gerekiyorsa ayrıca onay gerekir.

## Uygulama ve son kontrol

- Onaydan sonra CLI sürümünün `--help` çıktısı, güvenli link hedefi ve `migration list` kontrol edilir. `db push --dry-run` çıktısında **yalnız bu tek sürüm** bulunmalıdır; beklenmeyen dosyada durulur. Kör `db push` veya otomatik history repair yapılmaz.
- Hedef owner/boş search_path, mevcut22 dosya/history ve beklenen eski CHECK/trigger adları doğrulanır. Orijinal SQL hash'i tekrar hesaplanır. Tek migration transaction'ı, mevcut5s lock timeout ve ortak runtime kilidiyle uygulanır. History kaydı ile gerçek şema tutarlı olmalıdır; araç dosya sürümünü koruyamıyorsa durulur, ayrı onaysız metadata düzeltmesi yapılmaz.
- Bu migration OP/XP, maaş/aidat/seçim kurallarını değiştirmez. Eski kitapların fiziksel ID/konumları korunur; yalnız doğrulanmış ücretli lisans eksiği varsa idempotent fiziksel onarım yapılabilir. Mevcut taşan/şüpheli veriyi silmek yerine transaction hata verir.
- Sonrasında yeni tabloların RLS/GRANT'ları, private/public RPC imzaları ve owner kontrolleri; `(container_id,actor_id,kind)` FK, pozitif miktar/ağırlık, karakter10/daire50 yükleri, immutable aktarım zinciri doğrulanır.
- Eski eşya JSON özeti yeni alanlar çıkarılarak, eski hareket özeti yeni nullable alanlar çıkarılarak karşılaştırılır. Eski katalog satırlarıyla yeni katalog tanımları ayrılır. Eski makbuz/level alanları yeniden yazılmaz. Cron job ve Realtime publication tanımları korunur.
- Canlı smoke testinin para/XP/eşya yazması gerekiyorsa ayrıca kapsamı onaylanır; canlıda fixture, saat değiştirme, gerçek kullanıcıyı banlama veya rastgele test hesabı yoktur. Önce mevcut salt okunur doğrulama; yayın sonrasında ayrıca onaylı oyuncu kabulü.

## Hata / telafi

1. **COMMIT öncesi hata, kapasite/kanıt sorunu, lock timeout:** tamamı rollback; history dahil sonuç kontrol edilir. Eski frontend açık kalır. Otomatik retry/force, trigger kapatma ve yetki gevşetme yoktur.
2. **COMMIT yanıtı belirsiz ağ hatası:** işlemi yeniden göndermeden history/sürüm, şema ve korunan kayıtlar READ ONLY incelenir. Başarı uydurulmaz veya ikinci uygulama yapılmaz.
3. **COMMIT başarılı, son kontrol başarısız:** yayın işaretleri oluşturulmaz; frontend yayımlanmaz. Veri/audit silmeden küçük forward-fix ayrı incelenir. Eski v1 RPC uyumluluğu kalır; eski UI yeni adet özelliklerini eksik sunabileceği için bu geçici durum ayrıca izlenir.
4. **Yanlış aktarım:** uygun hedef kapasitesi/aktif okuma şartlarıyla yeni request ve ters hareket; eski audit silinmez. Satın alma iadesi/kitap silme veya XP geri alma için onaylanmış işlem yoksa manuel iş uydurulmaz.
5. **Tam yedek restore son çaredir:** yedek snapshot'ından sonra oluşan kullanıcı/cron işlemlerini kaybettirebilir. Bu aralığın delta uzlaşması ve ayrı geri yükleme onayı olmadan canlı restore yapılmaz. Ücretli PITR varmış gibi sıfır veri kaybı garantisi verilmez.

## Pages yayın kilidi

PR #36'daki workflow'da otomatik `push main`/PR olayları yalnız test/build çalıştırır. `upload-pages-artifact` ve `deploy-pages` sadece `deploy` job'undadır; bu job yalnız **manuel workflow_dispatch + publish_pages=true + main** ile ve `build/database/release_guard` başarılarından sonra çalışabilir.

`release_guard`, manuel olarak onaylanmış tam `release_sha` ile GitHub'ın çalıştırdığı `github.sha` eşleşmesini ve aşağıdaki repository Variables işaretlerini kontrol eder. Varsayılan boş/yanlış durumda hata verir. Build veya merge hiçbir işareti otomatik doldurmaz.

| Repository Variable | Sadece migration doğrulandıktan sonra girilecek değer |
|---|---|
| `PAGES_DB_PROJECT_REF` | `rmoytuncahutqurttknt` |
| `PAGES_DB_MIGRATION_VERSION` | `20261129214827` |
| `PAGES_DB_MIGRATION_SHA256` | `5649147381e49f69af3090cb077777a46365df9dad973774ef8e4d30d0b38fea` |

Bu değerler **operatörün doğrulama beyanıdır**, veritabanına kriptografik sorgu kanıtı değildir. Gerçek migration/history/veri kontrolü yerine geçmez. Marker yalnız gerçek başarı ve onay sonrasında yetkili repo sahibi tarafından kaydedilir. Yeni Supabase secret/service_role veya DB parolası Actions'a eklenmez.

Mevcut GitHub bağlantısında repository Variables erişimi HTTP403 verdi. Bu nedenle bu değerler okunmuş/ayarlanmış iddia edilmez; tekrar tekrar aynı erişim yöntemi denenmedi. Repo sahibi gerektiğinde Settings → Secrets and variables → Actions → Variables üzerinden girer. Şimdilik **girilmemelidir**. Otomatik yayın her durumda olay filtresiyle kapalıdır; işaretler eksikse manuel yayın da kapalıdır.

Manuel yayın seçimi varsayılan false'tur; sıradan manuel CI isteği de yayın yapmaz. Ayrı Pages onayı alındığında yalnız onaylı main commit SHA ile dispatch yapılır. GitHub Pages ortamına ek required-reviewer koruması isteğe bağlı ikinci bariyerdir; varmış gibi varsayılmadı veya plan gerektiren özellik etkinleştirilmedi.
