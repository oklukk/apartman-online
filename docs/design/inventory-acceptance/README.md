# Gerçek Auth/PostgREST ile Chromium kabulü

Bu görseller sentetik API/oyun kabuğundan üretilmedi. Gerçek `App`, gerçek yerel Auth giriş formu/kalıcı oturumu ve gerçek PostgREST RPC'leri kullanılır. Hesaplar, kitaplar ve OP yalnız disposable test verisidir; canlı oyuncu bilgisi yoktur.

`npm run prepare:inventory-http`, ardından `npm run test:inventory-http -- --browser` temiz yığında8 PNG ve [makine raporu](report.json) üretir. 320/390/768/1440 px ve açık/koyu tema kontrol edilir;390/1440 PNG'leri saklanır. Yatay taşma, JavaScript hatası ve hosted ağ isteği yoktur. Sadece bu yerel görsel testte Google font import'u kaldırılır; üretim CSS'i değişmez. PNG ve hedef içerik için piksel tabanlı boş görüntü kontrolü vardır.

| Görünüm |390 açık |390 koyu |1440 açık |1440 koyu |
|---|---|---|---|---|
| Öğrenilmiş0 /8 XP |[PNG](skills-390-light.png)|[PNG](skills-390-dark.png)|[PNG](skills-1440-light.png)|[PNG](skills-1440-dark.png)|
| Dairede sahip olunan kitap |[PNG](home-390-light.png)|[PNG](home-390-dark.png)|[PNG](home-1440-light.png)|[PNG](home-1440-dark.png)|

Tam sayfa görüntülerinde sabit alt menü Chromium'un yakalama konumunda kalabilir; içerik normal olarak kaydırılır. Fiziksel cihaz kabulü yapılmadı. [Teknik kabul raporu](../../INVENTORY_PRE_RELEASE.md).
