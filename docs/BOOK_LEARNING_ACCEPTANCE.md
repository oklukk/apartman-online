# Aşama1 — Mevcut kitap/öğrenme düzeltmelerinin kabulü

Başlangıç `main`: `b97ee599e23254b6586f60deff91845839f5107f`. Bu görev incelendiğinde kitap düzeltmesi PR #33 ve ilk envanter PR #34 zaten birleştirilmişti. Kullanıcı, bildirilen hataların **önceki sürüme ait olduğunu** doğruladı. Çalışan sistemi yeniden kurmak veya yeni bir XP kuralı eklemek yerine mevcut düzeltme gerçek PostgreSQL kabulüyle sınanır.

## Kök neden / mevcut düzeltme

- Eski sürümde `xp_completion_definitions` içinde dört `timed.plumbing.*` tanımı yoktu. Sunucu süre dolan faaliyeti eski modül yolu sanarak `Selected skill uses timed learning, not legacy modules` hatası veriyordu. Sonuç transaction'ı geri alındığından XP, öğrenildi durumu ve günlük oluşmuyordu.
- Bu hata senaryosunda satın alma **silinmiyor**: `timed_library`,30 OP cüzdan hareketi ve aktif okuma korunuyor. Genel “kitap kayboldu” bildiriminin fiziksel veri kaybı olduğu doğrulanmadı; şu an sahiplik kaybı bulgusu yok.
- Mevcut #33 migration'ı dört tanımı kataloğa bağlı ve idempotent ekliyor. Eski kayıtları sıfırlamadan aynı bekleyen okuma tamamlanabiliyor.
- İlk okuma8 XP verir: yetenek öğrenilmiş olur fakat eski20 XP seviye1 eşiği nedeniyle **seviye0** kalır. Satın alma kendi başına öğrenme/XP sağlamaz. Yeni seviye veya süre kuralı eklenmedi.
- #34 kitap eşyasını `timed_library` sahipliğinden envantere bağlıyor. Bu PR o modeli yeniden oluşturmaz. Kapasite/ağırlık/aktarımı tamamlayan ikinci PR bunun üzerine gelir.

## Bu PR'daki değişiklik

- Yetenekler listesinin boş durumu istenen metne hizalandı: “Henüz öğrenilmiş bir yeteneğin bulunmuyor.” Öğrenilmemiş alanın adı/faaliyetleri listelenmez; keşif Kitapçı'dadır.
- `tests/books.mjs` gerçek PostgreSQL üzerinde eksik tanım hatasını yeniden üretir; mevcut düzeltmeyi uygulayıp sahiplik, zaman, öğrenme, veri koruma ve erişimi doğrular.
- Yeni `test:books`, mevcut disposable test altyapısını kullanır ve CI veritabanı işine eklenir. Yeni bağımlılık yoktur.
- UI testi artık öğrenilmiş seviye0'ı ve öğrenilmemiş alanın gizlenmesini ayrı ayrı doğrular.

**Yeni migration gerekmedi:** gerekli hata düzeltmesi zaten geçmişteki21. migration'dadır. Eski22 migration değişmedi. Canlıda DDL, finalize/snapshot RPC veya veri düzeltme çağrısı yapılmadı.

## Canlı salt okunur kontrol —29 Kasım2026

Hedef `rmoytuncahutqurttknt`, durum ACTIVE_HEALTHY;22 migration uygulanmış. Tek `BEGIN READ ONLY` transaction'ında yalnız tablo sayımları incelendi:3 profil/üyelik,1 satın alınmış kitap,1 envanter eşyası,1 tamamlanmış okuma,1 timed XP makbuzu,4 tamamlanma tanımı. Kitabı olmayan eşya veya eşyası eksik kitap:0. İsim/e-posta/token/kişisel bakiye yayımlanmadı. Devam eden faaliyeti sonuçlandıran RPC **çağrılmadı**.

Güvenlik advisor'ı private kapalı tablolarda “RLS açık/politika yok” INFO ve mevcut sızdırılmış parola korumasının kapalı olduğu WARN bildiriyor. Kapalı private tabloya oyuncu politikası açılmadı; parola ayarı bu işte değiştirilmedi. [Parola koruması açıklaması](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Bu uyarı kitap/envanter mutasyon yetkisi değildir.

## Tekrar üretim

```sh
npm test
npm run test:books
npm run test:ui
npm run test:timed-ui
npm run build
```

`test:books` sabit localhost55432 üzerindeki yeni `apartman_a22d_learning` DB'sini oluşturur/siler. Diğer aynı adlı DB paketleriyle sırayla çalıştırılmalıdır.8 kontrol grubu: tek ücret/sahiplik; yetersiz bakiye/okuma yasağı;2 saat ve erken sonuç reddi; eski hata/rollback; #33 onarımı; #34 backfill koruması; iki bağlantı/yeniden oturum/tekrar; özel verilerin başka oyuncuya kapalı olması. Auth kayıtları ve JWT bağlamı **sentetiktir**; gerçek Auth HTTP/MFA/Realtime kabulü diye sunulmaz.

## Veri koruma / kalan iş

Güvenilir sahiplik ve makbuzlar yeni testlerde satır/hash karşılaştırmasıyla korunur. Belirsiz kayıt için varsayımsal kitap, yetenek veya tahsilat oluşturulmaz. Gerçek oyuncu backfill'i/seed'i yapılmadı. Kullanıcı eski hataların düzeldiğini onayladığından yeni bir canlı onarım istenmez.

Aşama2 ayrı dal/PR'da mevcut envanteri10/50 birim, yapılandırılabilir ağırlık/adet, aktif okuma kilidi, güvenli satın alma/aktarım ve veri geçişi kurallarıyla tamamlayacaktır. Birleştirme/yayın ayrıca kullanıcı onayı ister.

## Yayın öncesi gerçek HTTP kabulü

Yerel Auth/PostgREST/Realtime kurulumu ve güncel kabul raporu bağımlı PR #36'daki `docs/INVENTORY_PRE_RELEASE.md` içindedir. Önceki SQL kimlik taklitleri gerçek HTTP kabulü olarak yeniden etiketlenmedi.

`test:db` sohbet kontrolü artık yalnız `SUBSCRIBED` kanal katılımını yeterli saymaz; sunucunun `postgres_changes` için gönderdiği başarılı system ACK'ini de bekler. ACK gelmeden gönderilen ilk mesaj, test ortamının CDC aboneliği henüz kurulmadığında kaçabiliyordu. Zaman aşımı ve hata kontrolleri korunur; gerçek mesaj alma şartı kaldırılmaz. Bu değişiklik yalnız testin hazır olma koşuludur, üretim sohbet kodunu değiştirmez.
