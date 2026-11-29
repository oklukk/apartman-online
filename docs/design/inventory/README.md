# Envanter — gerçek Chromium kanıtı

29 Kasım 2026. `npm run preview:inventory` + yeni fixture üzerinde `npm run test:inventory-browser`.

**Sınır:** Hesap/ana oyun verisi sentetik fixture'dır. Satın alma, okuma, adet, kapasite ve aktarımlar gerçek disposable PostgreSQL RPC'leriyle çalışır. Tarayıcı canlı Supabase'e bağlanmaz. Gerçek yerel Auth HTTP/SQL kabulü ayrı `test:inventory-auth` paketidir; bu görseller gerçek kullanıcı veya hosted Auth kabulü değildir.

320/390/768/1440 px, açık/koyu tema; büyük yazı/kompakt görünüm/hareket azaltma; klavye skip-link ve görünür odak kontrol edildi. [Makine raporu](report.json), PNG'nin ve hedef içerik bölgesinin boş arka plan olmadığını da denetler. Görsel incelemede taşma dışında kartların, miktar alanlarının ve okuma kilidinin okunabilirliği kontrol edildi. Fiziksel cihaz kontrolü yapılmadı.

| Görünüm | 390 açık | 390 koyu | 1440 açık | 1440 koyu |
|---|---|---|---|---|
| Karakter envanteri | [PNG](character-390-light.png) | [PNG](character-390-dark.png) | [PNG](character-1440-light.png) | [PNG](character-1440-dark.png) |
| Daire envanteri | [PNG](home-390-light.png) | [PNG](home-390-dark.png) | [PNG](home-1440-light.png) | [PNG](home-1440-dark.png) |
| Aktif okuma/taşıma kilidi | [PNG](active-reading-390-light.png) | [PNG](active-reading-390-dark.png) | [PNG](active-reading-1440-light.png) | [PNG](active-reading-1440-dark.png) |
| Kitapçı / gerçek konum | [PNG](library-390-light.png) | [PNG](library-390-dark.png) | [PNG](library-1440-light.png) | [PNG](library-1440-dark.png) |
| Öğrenilmiş seviye0 / 8 XP | [PNG](learned-skill-390-light.png) | [PNG](learned-skill-390-dark.png) | [PNG](learned-skill-1440-light.png) | [PNG](learned-skill-1440-dark.png) |
| Büyük yazı + kompakt + hareket azaltma | [PNG](preferences-390-light.png) | [PNG](preferences-390-dark.png) | [PNG](preferences-1440-light.png) | [PNG](preferences-1440-dark.png) |

Tam sayfa PNG'ler kaydırılabilir bütün içeriği gösterir. Chromium, sabit alt navigasyonu yakalama anındaki viewport konumunda çizdiği için uzun PNG'de menü ortada görünebilir. Gerçek 390×844 kaydırılmış viewport örnekleri: [açık](character-viewport-390-light.png), [koyu](character-viewport-390-dark.png). Menü ekranın altında kalır; içerik normal olarak kaydırılabilir.

Bozuk RPC cevabından sonra işlemler kapalı ve yenileme mümkün: [390 hata görünümü](invalid-response-390.png).

![390 gerçek viewport](character-viewport-390-light.png)

![1440 daire envanteri](home-1440-dark.png)
