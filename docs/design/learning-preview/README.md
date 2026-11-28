# A2-2d/1 — Gerçek Chromium önizlemeleri

Yalnız sentetik, localhost'a bağlı öğrenme incelemesi. Gerçek Auth/XP/ödeme kabulü
değildir. Görünen ilerleme ve ödül kayıtları salt okunur örneklerdir. Deneme yanıtları
bu değerleri değiştirmez. Yeni dosyalar önceki UI/UX v2 kanıtlarını değiştirmez.

40 gerçek Chromium PNG'si: 390 ve 1440 px, açık/koyu; genel görünüm, seçim,
sıralama, eşleştirme, seçim geri bildirimi, bekleyen/ödenmiş ödül, seviye 3 örneği,
yükleme hatası ve yükleniyor durumu. 320 ve 768 px de davranış/taşma matrisindedir.

| Görünüm | Mobil açık / koyu | Masaüstü açık / koyu |
|---|---|---|
| Yetenekler | [390 açık](overview-390-light.png) / [koyu](overview-390-dark.png) | [1440 açık](overview-1440-light.png) / [koyu](overview-1440-dark.png) |
| Seçim | [390 açık](selection-390-light.png) / [koyu](selection-390-dark.png) | [1440 açık](selection-1440-light.png) / [koyu](selection-1440-dark.png) |
| Sıralama | [390 açık](ordering-390-light.png) / [koyu](ordering-390-dark.png) | [1440 açık](ordering-1440-light.png) / [koyu](ordering-1440-dark.png) |
| Eşleştirme | [390 açık](matching-390-light.png) / [koyu](matching-390-dark.png) | [1440 açık](matching-1440-light.png) / [koyu](matching-1440-dark.png) |
| Deneme geri bildirimi | [390 açık](selection-feedback-390-light.png) / [koyu](selection-feedback-390-dark.png) | [1440 açık](selection-feedback-1440-light.png) / [koyu](selection-feedback-1440-dark.png) |
| Başarı / bekleyen XP | [390 açık](pending-390-light.png) / [koyu](pending-390-dark.png) | [1440 açık](pending-1440-light.png) / [koyu](pending-1440-dark.png) |
| Ödenmiş ödül örneği | [390 açık](paid-390-light.png) / [koyu](paid-390-dark.png) | [1440 açık](paid-1440-light.png) / [koyu](paid-1440-dark.png) |
| Seviye 3 örneği | [390 açık](level3-390-light.png) / [koyu](level3-390-dark.png) | [1440 açık](level3-1440-light.png) / [koyu](level3-1440-dark.png) |
| Hata | [390 açık](error-390-light.png) / [koyu](error-390-dark.png) | [1440 açık](error-1440-light.png) / [koyu](error-1440-dark.png) |
| Yükleniyor | [390 açık](loading-390-light.png) / [koyu](loading-390-dark.png) | [1440 açık](loading-1440-light.png) / [koyu](loading-1440-dark.png) |

[Chromium davranış/piksel kontrol raporu](browser-report.json) ve
[kaynak/veritabanı/üretim korunumu raporu](verification.json).
PNG piksel kontrolü yalnız boş/eksik yakalamayı reddeder; insan tasarım onayı değildir.

Görüntüler bir senaryonun belirli kaydırma konumunu gösterir; sayfanın bütün içeriği
tek mobil ekran içine sıkıştırılmaz. Sabit alt menü ve masaüstü sol menü korunur.
Tarayıcıda ayrıca 24 sorunun hepsi gerçek doğal kontrollerle çözülmüştür.

Tekrar üretim, kapsam sınırı ve kalan d/2–d/4 işleri:
[teknik teslim belgesi](../../game-systems-stage1/A2_2D1_LEARNING_PREVIEW.md).

![Mobil deneme geri bildirimi](selection-feedback-390-light.png)

![Masaüstü öğrenme yolu](overview-1440-light.png)
