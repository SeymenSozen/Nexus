# Changelog

Nexus projesindeki tüm önemli değişiklikler bu dosyada belgelenecektir.

Bu proje [Semantic Versioning](https://semver.org/lang/tr/) standardına uymaktadır.

---
## [1.4.0] - 2026-12-03

### Added
- **OBS WebSocket Yayın Kontrolü (`obs-websocket-js`):** OBS Studio bağlantısını, canlı yayın (`isStreaming`), kayıt ve aktif sahne durumunu 3 saniyede bir takip eden otomatik dinleyici altyapısı eklendi. Yayın aktif değilken dış API isteklerini (ByNoGame / HenrikDev) duraklatarak token ve rate-limit koruması sağlar.
- **İnteraktif Başlangıç Onayı & Otomatik Algılama:** Yayın kapalıyken sunucu başlatıldığında terminal üzerinden `E/H` manuel onay mekanizması ve bekleme esnasında OBS yayını başlatıldığı an otomatik devreye giren `askOrAutoStart` akışı eklendi.
- **Valorant Canlı Rank / KP Widget'ı:** HenrikDev API v2 entegrasyonu ile güncel lig, KP, son maç değişimi ve ELO bilgilerini 30 saniyede bir çeken (HTTP 429 rate-limit korumalı) servis, `/api/valorant` uç noktası ve `/valorant` overlay rotası eklendi.
- **Donate Bar (Bağış Hedefi) Widget'ı:** Belirlenen başlangıç tarihinden günümüze kadar toplanan bağışları hedef tutarla oranlayan, özelleştirilebilir renk ve animasyon destekli `/api/donate-bar` uç noktası ve `/donate-bar` şablonu eklendi.
- **Top 5 Bağışçı Listesi:** Belirli bir tarih aralığından itibaren en yüksek bağış yapan ilk 5 kişiyi toplam tutar ve bağış adediyle sıralayan `/api/top5` uç noktası ve `/top5` overlay arayüzü eklendi.
- **Esnek Türkçe Tarih Çözümleyici (`parseFlexibleDate`):** `"30 Kasım 2026"`, `"30.11.2026"` ve `"2026-11-30"` formatlarını destekleyen tarih ayrıştırıcı eklendi.
- **Test Bağışı Kontrolü:** ByNoGame test bağışlarını listelerden gizleme (`IGNORE_TEST_DONATES`) ve toplam hedef hesaplamalarına dahil etme (`COUNT_TEST_DONATES`) seçenekleri getirildi.

### Changed
- `START_DATE` ve `END_DATE` yapısı modülerleştirilerek widget bazlı `DONATE_BAR_START_DATE` ve `TOP5_START_DATE` parametrelerine bölündü.
- `/api/status` uç noktası OBS bağlantı durumu, aktif yayın bilgisi ve Valorant servis hazırlık durumunu dönecek şekilde genişletildi.
- `.env.example` ve `.gitignore` dosyaları yeni modüller ve güvenlik kurallarıyla güncellendi.

## [1.3.0] - 2026-08-29

### Added
- **Kick Channel Rewards Desteği:** Kick canlı yayın kanal puanı/ödül kullanım bildirimleri için tam teşekküllü widget sistemi eklendi.
- **Ödül API Uç Noktaları:**
  - `POST /api/rewards`: Bot üzerinden tetiklenen ödülleri doğrulayarak kuyruğa alma ve 409 çakışma kontrolü.
  - `GET /api/rewards`: Bekleyen ödül kuyruğunu listeleme.
  - `DELETE /api/rewards`: Ekranda gösterilen ödülü kuyruktan çıkarma ve son ID takibi.
- **Frontend & Görsel Katman:**
  - `templates/rewards.html`: Ödül bildirimleri için DOM şablonu.
  - `static/css/rewards.css`: Kick temalı koyu petrol, neon yeşil ve elektrik turkuaz renk paletine sahip cam efekti arayüz tasarımı.
  - `static/js/rewards.js`: Dinamik ses fallback mekanizmalı, asenkron kuyruk dinleme döngüsü (5 saniye gösterim süresi).
- **Dinamik Ses Motoru:**
  - Ödül başlığına özel ses dosyası arama (`/static/sounds/{slug}.mp3`).
  - Dosya bulunamadığında veya hata durumunda otomatik varsayılan (`reward.mp3`) fallback desteği.

### Changed
- `server.js` Express middleware yapılandırması güncellendi (`express.json()` ve `express.urlencoded()` gövde çözümleme eklendi).
- `/rewards` rotası statik şablon render edecek şekilde bağlandı.
## [1.2.0] - 2026-08-28

### Added (Eklenenler)
Ş
* **Canlı Bağış Bildirim Widget'ı (Overlay):** OBS ve yayın yazılımları için tarayıcı kaynağı (Browser Source) uyumlu modern, neon parlamalı ve duyarlı alert arayüzü eklendi.
* **Kuyruk ve Durum Yönetimi (Pending API):** `/api/donates` endpoint'i üzerinden `scope: pending` başlığı ile bekleyen bağışları sorgulama (`GET`) ve ekrana basılan bağışları kuyruktan temizleme (`DELETE`) mekanizması kuruldu.
* **Akıllı Sıralama ve Döngü Mimarisi:** Gelen bağışların üst üste binmesini önleyen, her alert için 7 saniye ekranda kalma ve bağışlar arası 3 saniyelik dinlenme payı bırakan asenkron döngü yapısı geliştirildi.
* **Dinamik Ses ve Efekt Entegrasyonu:** Bağış geldiğinde otomatik tetiklenen ve 3. saniyede kontrollü şekilde sonlanan bildirim sesi (`/static/sounds/donate.mp3`) entegrasyonu sağlandı.
* **Tipografi ve Görsel Hiyerarşi:** `Caacupe One` font desteğiyle Türkçe karakter uyumu sağlandı; bağışçı nicki, tutar ve mesaj için özelleştirilmiş neon turkuaz ve sarı renk paleti uygulandı.

## [1.1.0] - 2026-08-18

### Added (Eklenenler)

* **ByNoGame Entegrasyonu:** ByNoGame API üzerinden sayfalama (pagination) destekli tüm bağış geçmişini otomatik çeken ve işleyen mekanizma eklendi.
* **Gizlilik ve İsim Maskeleme (Replace Modu):** `.env` üzerinden yönetilen `NAME` ve `NICK` parametreleriyle bağışçı isimleri ve mesajlarındaki hassas metinleri otomatik maskeleme/değiştirme özelliği getirildi.
* **Tarih Aralığı Filtreleme (Date Range):** `START_DATE` ve isteğe bağlı `END_DATE` yapılandırmasıyla bağışları belirli tarih aralıklarına göre dinamik olarak filtreleme ve sınırsız/güncel zaman desteği eklendi.
* **Formatlama ve Veri İşleme:** Ham bağış verileri için yerelleştirilmiş Türkçe tarih (`toLocaleDateString`) formatlama ve toplam bağış tutarı hesaplama mantığı entegre edildi.
* `.env.example` şablonu yeni eklenen parametrelerle güncellendi.

## [1.0.0] - 2026-08-17

### Added (Eklenenler)
* Projenin temel Express.js altyapısı kuruldu.
* `server.js` üzerinden temel HTTP sunucusu ve `/api/status` endpoint'i eklendi.
* `.env` desteği ile dinamik `PORT` ve `HOST` yapılandırması sağlandı.
* Sıfır bağımlılık felsefesiyle terminal logları için `picocolors` entegrasyonu yapıldı.
* Geliştirme süreci için `nodemon` ve canlı ortam için `npm start` / `npm run dev` scriptleri tanımlandı.
* Profesyonel `README.md` dokümantasyonu projeye eklendi.