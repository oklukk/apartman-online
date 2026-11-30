# PR #35 / #36 — yayın öncesi teknik kabul

**Kontrollü hazırlık güncellemesi (30 Kasım):** #35 onayla `5ea6c3b` üzerinden main'e birleştirildi; #36 hedefi main olarak güncellendi ve açık/taslak kaldı. Aşağıdaki önceki kabul kayıtları tarihsel kanıttır. Güncel yedekleme, telafi ve manuel Pages kilidi [INVENTORY_ROLLOUT_PLAN.md](INVENTORY_ROLLOUT_PLAN.md) içindedir. Canlı migration/yayın yapılmadı.


29 Kasım 2026. Bu rapor önceki SQL köprüsü kabulüne **gerçek Auth → PostgREST → PostgreSQL RPC** ve gerçek Realtime/TOTP doğrulamasını ekler. Canlı migration/yayın onayı değildir.

## PR değerlendirmesi ve bağımlılık

| PR | Teknik değerlendirme | Bağımlılık |
|---|---|---|
| #35 — kitap/öğrenme kabulü | **Birleştirmeye hazır**; kendi güncel CI sonucu ayrıca PR açıklamasında | `main` → #35; yeni migration yok |
| #36 — 10/50 envanter | **Birleştirmeye hazır**, önce #35 ve sonrasında ayrı canlı migration/yayın onayı gerekir | #35 → #36; önce backend 23, sonra v2 frontend |

Kontrol edilen ana dal `b97ee599e23254b6586f60deff91845839f5107f`. #35'in CDC test düzeltmesi `44fe08cfc4d4a193d96ab29cb3df91bb42df6c92`; #36 bu dala senkronlandı. PR tabanları korunur; #35 birleştikten sonra #36 tabanı `main` yapılmalı, birleştirme yöntemi squash ise bağımlı dal diff/CI tekrar kontrol edilmelidir. Yeni PR, otomatik merge veya Pages yayını yapılmadı.

## Eksik `test:db` altyapısı nasıl giderildi?

`work/local-status.json` eksikliği yalnız dosya eksikliği değildi: Auth, Data API ve Realtime içeren çalışan yerel bir yığın yoktu. Önceki testler gerçek GoTrue HTTP kimliği sonrasında SQL context köprüsü kullanıyordu; bunlar PostgREST kabulü olarak etiketlenmedi.

Standart CLI 2.75 kurulumu, PostgreSQL 17 Supabase imajının açılması sırasında 7,9 GB ortam/VFS disk sınırına takıldı. Canlıya yönlendirilmedi. Bunun yerine:

- Pinned PostgreSQL 17 Alpine tabanı, gerçek **pg_cron 1.6.7** ve **wal2json 2.6** ile hazırlandı. Kaynak arşivleri SHA-256 doğrulanır; derleme CA'sı BuildKit secret mount'udur, imaja/deploy'a eklenmez.
- Gerçek **GoTrue 2.186.0** ve **PostgREST 14.3**, ayrı disposable konteynerlerde çalışır. Token imzasını/rolünü PostgREST kendisi doğrular; test köprüsü JWT GUC'si yazmaz.
- Gerçek **Realtime 2.63.0** resmî OCI digest'inden doğrulanan `/app` release dosyaları kullanılarak çalıştırılır. Büyük işletim sistemi/AWS-CLI imaj katmanları çıkarılmaz. Uygulama kodu/cevapları taklit edilmez. Bu sürüm mevcut hosted servisin birebir sürüm eşitliği iddiası değildir.
- Loopback HTTP/WebSocket proxy yalnız Auth/REST/Realtime yollarını iletir; kullanıcı kimliği veya başarı/XP üretmez. Özel şema Data API'ye açılmaz.
- GoTrue'nun doğru `GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated` yerel varsayılanı kullanılır. Test kullanıcılarının e-posta teyidi ve TOTP yalnız bu yığında yapılandırılır; repository canlı Auth ayarları değişmez.
- PostgreSQL 17.11 güvenlik değişikliği nedeniyle test sunucusunda sadece bilinen `pgoutput,wal2json` output plugin'leri açıkça allowlist'e alınır. Güvenlik kontrolü kapatılmaz. [Resmî değişiklik](https://supabase.com/changelog/postgres-15-19-17-11-breaking-changes).
- Gerçek cron extension ve job kayıtları vardır; testte arka plan cron yürütmesi kapalıdır. Eski paket işlevi açıkça çağırır; zamanlanmış otomatik yürütme kabulü diye sunulmaz.

Yığın yalnız kendi etiketli kaynaklarını oluşturur/temizler; önceden var olan container veya `work/local-status.json` varsa durur. Konfigürasyon, parolalar, API anahtarları ve oyuncu giriş bilgileri yalnız ignore edilen çalışma dosyalarında/işlem belleğindedir; iş bitince silinir. Docker hata çıktısı oluşturulan kimlik bilgilerini yazdırmayacak şekilde maskelenir. İlk başarısız yerel kurulum çıktısındaki geçici test kimlik bilgileri/log temizlendi; canlı anahtar hiç kullanılmadı.

## Bulunan test yarışı

Eski `tests/database.mjs`, kanal `SUBSCRIBED` olur olmaz ilk mesajı gönderiyordu. Bu yalnız kanal katılımıdır; PostgreSQL CDC aboneliği henüz kurulmamış olabiliyordu. Gerçek serviste `system` olayıyla gelen `extension=postgres_changes, status=ok` ACK'ini bekleyince gerçek INSERT iletimi doğrulandı.

#35'te test, hem kanal katılımını hem bu sunucu ACK'ini bekleyecek şekilde düzeltildi. Hata/zaman aşımı ve gerçek mesaj alma şartı korunur; sleep ile başarı varsayılmaz. **Üretim sohbet/Realtime kodu değiştirilmedi.**

## Gerçek protokol kabul sonuçları

`npm run test:inventory-http` temiz yığını başlatır, mevcut `npm run test:db` ile aynı `tests/database.mjs` dosyasını aynen yürütür, ardından yeni HTTP paketini çalıştırır.

| Paket | Sonuç / kanıt |
|---|---|
| `test:db` | **13/13 başarılı**: kayıt/giriş/yenileme/oturum, davet, 13 eşzamanlı istekte12 daire, kullanıcı izolasyonu, iki yönde gerçek Realtime mesajı, geçmiş/spam, engel/şikâyet, oy tekilliği/süre/sonuç/kasa ve RLS |
| `tests/inventory-http.mjs` | **8/8 başarılı**: gerçek giriş, kendi envanteri, anonim/sakin olmayan reddi, tek30 OP tahsilat/retry/reconnect, 2 saat okuma/erken sonuç reddi, kalıcı seviye0/8 XP, aktarım/kısmi adet/iki cihaz, RLS/başka kullanıcı reddi, kapasite yarışı, gerçek TOTP/AAL2, mevcut staff AAL1 reddi ve oturum iptali |
| Chromium gerçek App | **8 gerçek PNG**; gerçek giriş formu ve kalıcı Auth oturumu, canlı yerel PostgREST verisi;320/390/768/1440, açık/koyu, yatay taşma yok |
| Tekrar edilen kaynak/UI/build |124 kaynak testi, `test:ui`, `test:timed-ui`, `test:inventory-ui`, build başarılı |
| Tekrar edilen SQL paketleri |`test:books`8; `test:inventory`13+3 rollback; `test:sql`, `test:v02`, `test:rbac`, `test:advanced` başarılı |

13+8 protokol grubu, önceki23 Auth/SQL-köprü grubundan **ayrı** bir kabul katmanıdır; toplama yaparak aynı test iki kez sayılmaz. Diğer A1/A2/XP/öğrenme paketleri güncel CI'da korunur. Ekranlar artık sentetik API/hesap kabuğu değildir; yalnız gerçek hesapların yerine kullanılan disposable test hesapları vardır. [Görüntüler ve makine raporu](design/inventory-acceptance/README.md).

Okuma testinde iki gerçek saati beklemek yerine yalnız disposable DB sahibinin saat fixture'ı2 saat ilerletilir. İstemci tarih göndermez. Gerçek ödeme/XP/kaynak/makbuz transaction'ı ve PostgREST COMMIT'i çalışır. `actor_skills` seviye0/8 XP kalır; tekrar sonuçlandırmada ikinci makbuz oluşmaz. Yetenekler gerçek sunucu DTO'suyla render edilir: öğrenilmiş0 görünür, öğrenilmemiş kart/faaliyetler yoktur. Sayfa yenileme bu sonucu korur.

TOTP testi gerçek enroll/challenge/verify yapar; AAL2 ile envanter çalışır. Yalnız taze disposable hesapta mevcut bootstrap kullanılıp staff işleminin eski AAL1 tokenını reddettiği ve AAL2 kabul ettiği doğrulanır. Canlı personel yetkisi atanmaz. Realtime için iki gerçek Auth hesabı ve WebSocket kullanılır; envanter private tabloları Realtime yayınına eklenmez.

## Salt okunur canlı migration ön kontrolü

Hedef **`rmoytuncahutqurttknt`**, ACTIVE_HEALTHY, PostgreSQL 17.11. Son veri kontrolü **29 Kasım 2026 23:50:32 Türkiye** (`20:50:32 UTC`). Bütün sorgular `BEGIN TRANSACTION READ ONLY` içinde; canlı snapshot/finalize veya başka mutasyon RPC'si çağrılmadı.

22 migration sürümü mevcut dosyalarla eşleşir (v0.3 dahil `20261116134945`). Yeni `20261129214827` uygulanmamış; çakışan yeni tablo yok. Eski katalog CHECK adları, sütun tipleri ve satın alma/eşya trigger'ları beklenen22 şemasına uygundur. İncelenen private RPC sahipleri postgres, `search_path` boş; mevcut Realtime yayını değişmedi.

| Kontrol | Sonuç |
|---|---:|
| Profil / sakinlik |3 /3 |
| Ücretli kitap / fiziksel eşya |1 /1 |
| Karakterde en yüksek yük |0 /10 |
| Dairede en yüksek yük |1 /50 |
| Kapasite aşımı |0 |
| Geçersiz ödeme/oyuncu/lisans kanıtı |0 |
| Lisansı olup fiziksel kitabı eksik |0 |
| Lisansı olmayan fiziksel kitap |0 |
| Yinelenen kitap |0 |
| Kitap/eşya sahibinde eksik üyelik veya yanlış aktör türü |0 |
| Geçersiz ağırlık / fiziksel kitapsız aktif okuma |0 /0 |

Denetim anında **veriye veya mevcut şemaya bağlı migration engeli bulunmadı**. İlk23:19 ölçümünde kitap karakterdeydi, son ölçümde dairedeydi; oyun denetim sırasında kullanılabiliyor. Bu nedenle tüm canlı kayıtların zaman boyunca değişmediği iddia edilmez. Bizim işlemlerimiz salt okunurdu; gerçek hareket/ödeme kaydı değiştirilmedi. Uygulamadan hemen önce aynı kontroller tekrarlanmalıdır. [Ön23 salt okunur SQL](sql/inventory-preflight.sql); bu script eski adet1 modeline aittir, yeni quantity modelini denetlemek için kullanılmaz.

Security Advisor tekrar okundu: kapalı private tablolar için beklenen RLS/politika yok INFO'su ve önceden mevcut [sızdırılmış parola koruması kapalı](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) WARN'ı var. Yeni public veri açığına ilişkin bulgu yok. Auth ayarı değiştirilmedi; bu mevcut ayar ayrı hesap güvenliği değerlendirmesidir, envanter migration engeli değildir.

Canlıda gerçek DDL/lock denemesi veya transaction rollback provası yapılmadı. Yeni migration'ın tam uygulanması, eski kitap/aktif okuma/XP/defter hash'lerinin korunması ve3 başarısız geçişin atomik rollback'i disposable PostgreSQL'de doğrulandı. Eski22 migration ve yeni23 SQL içeriği bu kabul sırasında değiştirilmedi.

## Tekrar üretim ve CI

Bulut çalışma alanında, mevcut Node/Python/Chromium ve Docker ile:

```sh
npm ci
npm run prepare:inventory-http
npm run test:inventory-http
# Gerçek App görüntüleri de istenirse, temiz bir yeni yığında:
npm run test:inventory-http -- --browser
```

Hazırlık yalnız test bileşenlerini indirir/derler; uygulamaya bağımlılık eklemez. SHA/digest pin'leri `tools/inventory-acceptance` içindedir. Mevcut `test:db` komutu kendi başına önceden çalışan gerçek yığın ve üretilmiş `work/local-status.json` ister. Dosyayı anahtar uydurarak elle doldurmak geçerli test kurulumu değildir.

Yeni CI adımları önceki testleri ve yayın koşullarını korur; yalnız disposable HTTP kabulünü ekler. Exact-head CI bağlantısı PR açıklamasında güncellenir. PR event'inde Pages artifact/yayın adımları atlanır.

## Kalan riskler ve yayın sırası

- **Onay zorunlu:** #35/#36 birleştirilmedi, migration uygulanmadı, Pages yayımlanmadı. Hazır değerlendirmesi bu işlemlerin izni değildir.
- Önce #35 onayı/merge; #36'yı main'e retarget et ve CI/diff kontrol et. #36'nın frontend'i yeni DTO beklediğinden **ayrı canlı SQL onayıyla backend 23 önce**, #36 merge/Pages sonra yapılmalıdır. Kör `db push`, eski migration replay'i veya staging SQL'i yoktur.
- Migration 5s lock timeout/global runtime kilidi altında çalışır; gerçek trafikte DDL bekleyebilir. Bekleme/çelişkide durup tekrar incele; veri silme veya kapasiteyi sessizce artırma yoktur.
- Daire değişimi/eski sahiplik/taşan veri sonradan oluşursa güvenli geçiş durur; manuel korumalı devir ayrı iştir. Başarılı transfer telafisi yeni request ile ters aktarım; audit silinmez. Commit sonrası SQL DROP/eski migration replay'iyle geri dönüş yapılmaz; önceki frontend v1 backend API'siyle uyumludur.
- Gerçek **yerel** Auth/MFA/Realtime ve PostgREST doğrulandı. Hosted servis, e-posta teslimatı, gerçek oyuncularla kabul ve fiziksel cihaz testi yapılmadı. Bunlar ancak ayrı canlı onayından sonra zararsız smoke/kabul planına alınabilir.
- Gerçek otomatik cron/worker davranışı yeniden aktive edilmedi. Önceki maaş/aidat/seçim/sohbet/personel kuralları değiştirilmedi; bu işte yeni oyun özelliği veya yeni canlı kaynak yoktur.
