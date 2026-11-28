import type {LearningModule} from './model';
// Public scenario data ONLY. Unpublished review content, no assessment keys.
export const learningModules = [
  {
    "code": "plumbing.starter.safe_valve",
    "skill": "plumbing",
    "ordinal": 1,
    "prerequisite": null,
    "title": "Güvenli vanayı seç",
    "goal": "Soruna uygun güvenli izolasyonu ayırt etmek.",
    "variants": [
      {
        "id": "plumbing.starter.safe_valve/review-1",
        "version": 1,
        "title": "Güvenli vanayı seç",
        "scenario": "Mutfak armatüründe küçük bir sızıntı var. Mutfak altındaki yerel vana erişilebilir ve çalışıyor. Ortak güvenlik hatlarına dokunmadan müdahale için hangi noktayı seçersin?",
        "kind": "selection",
        "options": [
          {
            "id": "choice_4d4754b1",
            "label": "Elektrik panosu"
          },
          {
            "id": "choice_ae308b75",
            "label": "Mutfak yerel vanası"
          },
          {
            "id": "choice_68e0c5af",
            "label": "Yangın hattı vanası"
          }
        ]
      },
      {
        "id": "plumbing.starter.safe_valve/review-2",
        "version": 2,
        "title": "Banyoda küçük bir sızıntı",
        "scenario": "Lavabonun altındaki bağlantı damlatıyor. Yerel vana erişilebilir ve çalışıyor. Ortak güvenlik hatlarını etkilemeden hangi müdahale noktasını seçersin?",
        "kind": "selection",
        "options": [
          {
            "id": "choice_8cbfbaa1",
            "label": "Yangın hattındaki vana"
          },
          {
            "id": "choice_0f62d44d",
            "label": "Lavabonun yerel kapatma vanası"
          },
          {
            "id": "choice_b3246f6f",
            "label": "Apartmanın ortak ana vanası"
          }
        ]
      }
    ]
  },
  {
    "code": "plumbing.starter.diagnostic_order",
    "skill": "plumbing",
    "ordinal": 2,
    "prerequisite": "plumbing.starter.safe_valve",
    "title": "Tanı adımlarını sırala",
    "goal": "Gözlem, kontrollü test ve kayıt sırasını öğrenmek.",
    "variants": [
      {
        "id": "plumbing.starter.diagnostic_order/review-1",
        "version": 1,
        "title": "Tanı adımlarını sırala",
        "scenario": "Ortak mutfaktaki bağlantıdan su sızıyor. İnceleme henüz başlamadı. Bakım çalışmasını güvenli bir ilk adımdan sonuç kaydına kadar sırala.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_32234c3d",
            "label": "Gözlenen sorunu incele"
          },
          {
            "id": "choice_de7a2f04",
            "label": "Hattı güvenle izole et"
          },
          {
            "id": "choice_644baf07",
            "label": "Sonucu kaydet"
          },
          {
            "id": "choice_0f3008a5",
            "label": "Kontrollü tanı testini yap"
          }
        ]
      },
      {
        "id": "plumbing.starter.diagnostic_order/review-2",
        "version": 2,
        "title": "Bir bağlantının izini sür",
        "scenario": "Çamaşır odasındaki bağlantının nereden sızdığını araştırıyorsun. Güvenli bir inceleme planı oluştur.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_ed80e216",
            "label": "Bağlantıdaki izleri gözle"
          },
          {
            "id": "choice_a1d64c1d",
            "label": "İlgili hattı güvenle izole et"
          },
          {
            "id": "choice_24587b9e",
            "label": "Bulguyu ve sonucu kaydet"
          },
          {
            "id": "choice_2c6b7e10",
            "label": "Kontrollü bir deneme yap"
          }
        ]
      }
    ]
  },
  {
    "code": "plumbing.starter.material_match",
    "skill": "plumbing",
    "ordinal": 3,
    "prerequisite": "plumbing.starter.diagnostic_order",
    "title": "Sorun ile malzemeyi eşleştir",
    "goal": "Belirti ve uygun malzeme ilişkisini kurmak.",
    "variants": [
      {
        "id": "plumbing.starter.material_match/review-1",
        "version": 1,
        "title": "Sorun ile malzemeyi eşleştir",
        "scenario": "Bakım defterinde üç farklı bulgu var. Her bulgu için uygun malzemeyi veya işlemi eşleştir.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_087789d9",
            "label": "Aşınmış conta"
          },
          {
            "id": "prompt_bdcde3ad",
            "label": "Gevşek bağlantı elemanı"
          },
          {
            "id": "prompt_fe1532ee",
            "label": "Kirli filtre"
          }
        ],
        "options": [
          {
            "id": "choice_d0c4fa5f",
            "label": "Uygun bağlantı elemanı"
          },
          {
            "id": "choice_7dac2074",
            "label": "Filtre temizliği"
          },
          {
            "id": "choice_ded64379",
            "label": "Uygun conta"
          }
        ]
      },
      {
        "id": "plumbing.starter.material_match/review-2",
        "version": 2,
        "title": "Üç küçük bakım notu",
        "scenario": "Bakım defterindeki üç bulguya uygun çözümü eşleştir. Her bulgu için en doğrudan müdahaleyi seç.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_92eec01a",
            "label": "Sifon contası sertleşmiş"
          },
          {
            "id": "prompt_1ae1ba51",
            "label": "Bağlantı elemanı uyumsuz"
          },
          {
            "id": "prompt_36d90a76",
            "label": "Süzgeçte tortu birikmiş"
          }
        ],
        "options": [
          {
            "id": "choice_7debaf9d",
            "label": "Uygun bağlantı elemanı"
          },
          {
            "id": "choice_d4ba99d7",
            "label": "Süzgecin temizlenmesi"
          },
          {
            "id": "choice_45d4b2f6",
            "label": "Uygun conta ile değişim"
          }
        ]
      }
    ]
  },
  {
    "code": "business.starter.document_match",
    "skill": "business",
    "ordinal": 1,
    "prerequisite": null,
    "title": "Belgeyi işlemle eşleştir",
    "goal": "İşlemi doğru belgeyle izlenebilir kılmak.",
    "variants": [
      {
        "id": "business.starter.document_match/review-1",
        "version": 1,
        "title": "Belgeyi işlemle eşleştir",
        "scenario": "Küçük bir bakım işi için tahsilat, satın alma ve teslim işlemleri yapıldı. Dosyayı doğru belge türleriyle düzenle.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_165cd749",
            "label": "Tahsilat"
          },
          {
            "id": "prompt_99f4630a",
            "label": "Satın alma"
          },
          {
            "id": "prompt_e8dc63b4",
            "label": "Teslim"
          }
        ],
        "options": [
          {
            "id": "choice_4fbc8607",
            "label": "Fatura"
          },
          {
            "id": "choice_9a4ad57e",
            "label": "Teslim belgesi"
          },
          {
            "id": "choice_4ff038ea",
            "label": "Tahsilat makbuzu"
          }
        ]
      },
      {
        "id": "business.starter.document_match/review-2",
        "version": 2,
        "title": "Bakım dosyasını düzenle",
        "scenario": "Ortak bakım için alınan malzeme ve teslimat belgeleri karışmış. Her işlemle ilgili belgeyi eşleştir.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_65d03aaa",
            "label": "Malzeme satın alındı"
          },
          {
            "id": "prompt_41f33b72",
            "label": "Ödeme tahsil edildi"
          },
          {
            "id": "prompt_de187094",
            "label": "Paket teslim edildi"
          }
        ],
        "options": [
          {
            "id": "choice_ac74c3b4",
            "label": "Tahsilat makbuzu"
          },
          {
            "id": "choice_fb7e30d5",
            "label": "Teslim belgesi"
          },
          {
            "id": "choice_b1a8457a",
            "label": "Fatura"
          }
        ]
      }
    ]
  },
  {
    "code": "business.starter.request_plan",
    "skill": "business",
    "ordinal": 2,
    "prerequisite": "business.starter.document_match",
    "title": "İhtiyacı plana dönüştür",
    "goal": "İhtiyaç doğrulaması ve planlama sırasını öğrenmek.",
    "variants": [
      {
        "id": "business.starter.request_plan/review-1",
        "version": 1,
        "title": "İhtiyacı plana dönüştür",
        "scenario": "Komşular ortak alan için bir bakım işi istiyor. Henüz malzeme veya tarih belli değil. İhtiyacı uygulanabilir plana dönüştüren adımları sırala.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_3a78c969",
            "label": "Malzemeleri listele"
          },
          {
            "id": "choice_2e0de0e7",
            "label": "İhtiyacı doğrula"
          },
          {
            "id": "choice_6b96875a",
            "label": "İşi planla"
          },
          {
            "id": "choice_10944175",
            "label": "Teklifleri karşılaştır"
          }
        ]
      },
      {
        "id": "business.starter.request_plan/review-2",
        "version": 2,
        "title": "Ortak alana yeni raf",
        "scenario": "Komşular ortak alan için raf istiyor. İşi, ihtiyaç belirsizliğinden uygulanabilir bir plana dönüştür.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_756f4118",
            "label": "Gerekli malzemeleri belirle"
          },
          {
            "id": "choice_90673955",
            "label": "İhtiyacı komşularla doğrula"
          },
          {
            "id": "choice_9b4fc977",
            "label": "İşin takvimini oluştur"
          },
          {
            "id": "choice_3aeb7536",
            "label": "Uygun teklifleri karşılaştır"
          }
        ]
      }
    ]
  },
  {
    "code": "business.starter.stock_choice",
    "skill": "business",
    "ordinal": 3,
    "prerequisite": "business.starter.request_plan",
    "title": "Stok kararını gerekçeli seç",
    "goal": "Talep ile mevcut stok arasındaki farkı hesaplamak.",
    "variants": [
      {
        "id": "business.starter.stock_choice/review-1",
        "version": 1,
        "title": "Stok kararını gerekçeli seç",
        "scenario": "Bakım işi için üç parça gerekiyor. Kullanılabilir stokta bir parça var. Gereksiz fazlalık oluşturmadan ne kadar yeni sipariş planlarsın?",
        "kind": "selection",
        "options": [
          {
            "id": "choice_0bd8b670",
            "label": "Üç adet planla"
          },
          {
            "id": "choice_954ad2e6",
            "label": "Sipariş verme"
          },
          {
            "id": "choice_cce92766",
            "label": "İki adet planla"
          }
        ]
      },
      {
        "id": "business.starter.stock_choice/review-2",
        "version": 2,
        "title": "Eksik parçayı hesapla",
        "scenario": "Bakım için beş bağlantı parçası gerekiyor. Depoda kullanılabilir iki parça var. Gereksiz stok oluşturmadan kaç parça planlarsın?",
        "kind": "selection",
        "options": [
          {
            "id": "choice_fb12fe89",
            "label": "Beş parça planla"
          },
          {
            "id": "choice_301393d3",
            "label": "Hiç parça planlama"
          },
          {
            "id": "choice_2e8f46c1",
            "label": "Üç parça planla"
          }
        ]
      }
    ]
  },
  {
    "code": "basic_teaching.starter.observable_goal",
    "skill": "basic_teaching",
    "ordinal": 1,
    "prerequisite": null,
    "title": "Gözlenebilir hedefi seç",
    "goal": "Öğrenme hedefini gözlenebilir davranış olarak ifade etmek.",
    "variants": [
      {
        "id": "basic_teaching.starter.observable_goal/review-1",
        "version": 1,
        "title": "Gözlenebilir hedefi seç",
        "scenario": "Bir komşuya şemadaki müdahale noktalarını tanımayı öğreteceksin. Öğrenmenin gerçekleştiğini gözlemleyebileceğin hedefi seç.",
        "kind": "selection",
        "options": [
          {
            "id": "choice_f6efa503",
            "label": "Ekranı açık tutar"
          },
          {
            "id": "choice_ea9c21ec",
            "label": "Şemada ilgili yerel vanayı seçer"
          },
          {
            "id": "choice_5bbafc71",
            "label": "Konuyu çok iyi anlar"
          }
        ]
      },
      {
        "id": "basic_teaching.starter.observable_goal/review-2",
        "version": 2,
        "title": "Öğrenildiğini nasıl görürüz?",
        "scenario": "Bir komşuya bakım belgesini tanımayı öğreteceksin. Sonucu gözlemleyebileceğin hedef hangisi?",
        "kind": "selection",
        "options": [
          {
            "id": "choice_fbe805d3",
            "label": "Ekranı uzun süre açık tutar"
          },
          {
            "id": "choice_df9d467a",
            "label": "Konuyu çok iyi bilir"
          },
          {
            "id": "choice_4fc82a20",
            "label": "İki örnek belgeyi türüne göre ayırır"
          }
        ]
      }
    ]
  },
  {
    "code": "basic_teaching.starter.practice_sequence",
    "skill": "basic_teaching",
    "ordinal": 2,
    "prerequisite": "basic_teaching.starter.observable_goal",
    "title": "Öğrenme adımlarını sırala",
    "goal": "Örnek, rehberli deneme ve geri bildirimi ayırmak.",
    "variants": [
      {
        "id": "basic_teaching.starter.practice_sequence/review-1",
        "version": 1,
        "title": "Öğrenme adımlarını sırala",
        "scenario": "Komşun bir işi ilk kez öğreniyor. Öğrenme oturumunu destekten bağımsız denemeye doğru düzenle.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_d7a87274",
            "label": "Birlikte dene"
          },
          {
            "id": "choice_db3f9134",
            "label": "Örnek göster"
          },
          {
            "id": "choice_a83bb390",
            "label": "Kanıta dayalı geri bildirim ver"
          },
          {
            "id": "choice_15b2bd10",
            "label": "Öğrenci kendi denesin"
          }
        ]
      },
      {
        "id": "basic_teaching.starter.practice_sequence/review-2",
        "version": 2,
        "title": "Birlikte öğrenme oturumu",
        "scenario": "Komşun iş emri doldurmayı ilk kez deniyor. Çalışmayı destekten bağımsız denemeye doğru sırala.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_ce979255",
            "label": "Bir örneği birlikte dene"
          },
          {
            "id": "choice_c53d3626",
            "label": "Kısa bir örnek göster"
          },
          {
            "id": "choice_2ac2e6db",
            "label": "Çalışmaya dayalı geri bildirim ver"
          },
          {
            "id": "choice_59fb507f",
            "label": "Komşun bağımsız denesin"
          }
        ]
      }
    ]
  },
  {
    "code": "basic_teaching.starter.feedback_match",
    "skill": "basic_teaching",
    "ordinal": 3,
    "prerequisite": "basic_teaching.starter.practice_sequence",
    "title": "Geri bildirimi bulguyla eşleştir",
    "goal": "Kişiyi etiketlemeden somut denemeye yanıt vermek.",
    "variants": [
      {
        "id": "basic_teaching.starter.feedback_match/review-1",
        "version": 1,
        "title": "Geri bildirimi bulguyla eşleştir",
        "scenario": "Çalışmalarda üç farklı bulgu gördün. Her biri için öğrenmeyi destekleyen geri bildirimi eşleştir.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_4711660d",
            "label": "Bir adım eksik"
          },
          {
            "id": "prompt_181b0bca",
            "label": "Gerekçe uyumsuz"
          },
          {
            "id": "prompt_73c77227",
            "label": "Doğru deneme"
          }
        ],
        "options": [
          {
            "id": "choice_bb203a25",
            "label": "Gerekçeyi yeniden açıklat"
          },
          {
            "id": "choice_eb7cfc76",
            "label": "Doğru stratejiyi pekiştir"
          },
          {
            "id": "choice_b26b9cd1",
            "label": "Eksik adımı kontrol ettir"
          }
        ]
      },
      {
        "id": "basic_teaching.starter.feedback_match/review-2",
        "version": 2,
        "title": "Üç farklı öğrenme notu",
        "scenario": "Kısa bir çalışmanın ardından üç ayrı bulgu elde ettin. Her biri için uygun geri bildirimi seç.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_1c462c49",
            "label": "Bir adım atlanmış"
          },
          {
            "id": "prompt_8e0f1142",
            "label": "Gerekçe sonuçla uyuşmuyor"
          },
          {
            "id": "prompt_e39a24f2",
            "label": "İzlenen yöntem doğru"
          }
        ],
        "options": [
          {
            "id": "choice_1ee0c9b2",
            "label": "Gerekçeyi yeniden açıklat"
          },
          {
            "id": "choice_085c32c7",
            "label": "Doğru stratejiyi pekiştir"
          },
          {
            "id": "choice_5d4eb2d5",
            "label": "Eksik adımı yeniden kontrol ettir"
          }
        ]
      }
    ]
  },
  {
    "code": "advanced_teaching.starter.evidence_sequence",
    "skill": "advanced_teaching",
    "ordinal": 1,
    "prerequisite": null,
    "title": "Kanıtla değerlendirmeyi sırala",
    "goal": "Ölçüt, kanıt ve sonraki çalışma bağlantısını kurmak.",
    "variants": [
      {
        "id": "advanced_teaching.starter.evidence_sequence/review-1",
        "version": 1,
        "title": "Kanıtla değerlendirmeyi sırala",
        "scenario": "Bir çalışma dosyası değerlendirilecek. Değerlendirmeyi görev kanıtına dayandıran adımları sırala.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_ddec3cf5",
            "label": "Çalışma kanıtını al"
          },
          {
            "id": "choice_1836080a",
            "label": "Ölçütü belirle"
          },
          {
            "id": "choice_1d6cea56",
            "label": "Sonraki çalışmayı planla"
          },
          {
            "id": "choice_323a697f",
            "label": "Ölçütle karşılaştır"
          }
        ]
      },
      {
        "id": "advanced_teaching.starter.evidence_sequence/review-2",
        "version": 2,
        "title": "Bir çalışmayı değerlendirmek",
        "scenario": "İki çözüm arasında karar vereceksin. Değerlendirmeyi kişisel izlenim yerine görev kanıtına dayandıracak sırayı oluştur.",
        "kind": "ordering",
        "options": [
          {
            "id": "choice_9a0bcda8",
            "label": "Çalışma kanıtını topla"
          },
          {
            "id": "choice_a8c6a4ea",
            "label": "Ölçütü önceden belirle"
          },
          {
            "id": "choice_d0be699c",
            "label": "Sonraki çalışmayı planla"
          },
          {
            "id": "choice_45a23355",
            "label": "Kanıtı ölçütle karşılaştır"
          }
        ]
      }
    ]
  },
  {
    "code": "advanced_teaching.starter.adaptation_match",
    "skill": "advanced_teaching",
    "ordinal": 2,
    "prerequisite": "advanced_teaching.starter.evidence_sequence",
    "title": "Çalışmayı kanıta göre uyarla",
    "goal": "Desteği veya zorluğu gözlenen ihtiyaca göre değiştirmek.",
    "variants": [
      {
        "id": "advanced_teaching.starter.adaptation_match/review-1",
        "version": 1,
        "title": "Çalışmayı kanıta göre uyarla",
        "scenario": "Üç komşunun çalışma sonuçları farklı. Her bulguya uygun sonraki çalışmayı eşleştir.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_d0515533",
            "label": "Görev çok kolay geldi"
          },
          {
            "id": "prompt_d7630bee",
            "label": "Ön koşul eksik"
          },
          {
            "id": "prompt_06302403",
            "label": "Sonuç tutarsız"
          }
        ],
        "options": [
          {
            "id": "choice_c0b37a45",
            "label": "Destekleyici örnek sun"
          },
          {
            "id": "choice_46f300d1",
            "label": "Farklı kanıtla yeniden değerlendir"
          },
          {
            "id": "choice_0175a9de",
            "label": "Gerekçelendirme ekle"
          }
        ]
      },
      {
        "id": "advanced_teaching.starter.adaptation_match/review-2",
        "version": 2,
        "title": "Herkese aynı çalışma mı?",
        "scenario": "Üç komşunun öğrenme bulguları farklı. Çalışmayı her bulguya uygun şekilde uyarla.",
        "kind": "matching",
        "items": [
          {
            "id": "prompt_57ac473e",
            "label": "Görev çok kolay geldi"
          },
          {
            "id": "prompt_17e20d74",
            "label": "Ön bilgi henüz eksik"
          },
          {
            "id": "prompt_875f1c07",
            "label": "İki denemenin sonucu tutarsız"
          }
        ],
        "options": [
          {
            "id": "choice_0e259a24",
            "label": "Destekleyici bir örnek sun"
          },
          {
            "id": "choice_2d815115",
            "label": "Farklı bir çalışmayla yeni kanıt al"
          },
          {
            "id": "choice_8dcf4b56",
            "label": "Gerekçelendirme isteyen bir adım ekle"
          }
        ]
      }
    ]
  },
  {
    "code": "advanced_teaching.starter.fair_criterion",
    "skill": "advanced_teaching",
    "ordinal": 3,
    "prerequisite": "advanced_teaching.starter.adaptation_match",
    "title": "Adil ölçütü seç",
    "goal": "Değerlendirmeyi kişisel etiket yerine ortak ölçüte bağlamak.",
    "variants": [
      {
        "id": "advanced_teaching.starter.fair_criterion/review-1",
        "version": 1,
        "title": "Adil ölçütü seç",
        "scenario": "Komşular aynı öğrenme görevini yaptı. Değerlendirmede hangi yaklaşımı kullanırsın?",
        "kind": "selection",
        "options": [
          {
            "id": "choice_e700fb3a",
            "label": "Her gün girene otomatik başarı"
          },
          {
            "id": "choice_d26a4b78",
            "label": "Açık ortak ölçüt ve görev kanıtı"
          },
          {
            "id": "choice_8062564d",
            "label": "Daha tanınan öğrenciye yüksek puan"
          }
        ]
      },
      {
        "id": "advanced_teaching.starter.fair_criterion/review-2",
        "version": 2,
        "title": "Adil bir değerlendirme",
        "scenario": "Aynı görevi yapan iki komşunun çalışmasını değerlendireceksin. Hangisi adil bir ölçüt olur?",
        "kind": "selection",
        "options": [
          {
            "id": "choice_e19566f6",
            "label": "Önceden açıklanan görev ölçütleri ve çalışma kanıtı"
          },
          {
            "id": "choice_62add74e",
            "label": "Komşunun ne kadar tanındığı"
          },
          {
            "id": "choice_099c1d03",
            "label": "Arka arkaya kaç gün giriş yaptığı"
          }
        ]
      }
    ]
  }
] satisfies LearningModule[];
