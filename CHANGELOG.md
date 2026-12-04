# Changelog

Nexus projesindeki tüm önemli değişiklikler bu dosyada belgelenecektir.

Bu proje [Semantic Versioning](https://semver.org/lang/tr/) standardına uymaktadır.
## [2.0.0] - 2026-12-04

### Major Architecture & Security Leap (Hermes Bridge & Zero-Trust HTTPS/WSS)
Bu sürümle birlikte **Nexus**, tek yönlü bir overlay sunucusundan çıkarak harici servislerle (Chara Discord Botu vb.) çift yönlü ve kriptografik olarak doğrulanmış haberleşebilen **Hermes Dış Köprü** mimarisine geçmiştir. Mimari kırılım ve güvenlik katmanı nedeniyle sürüm doğrudan **2.0.0** olarak yükseltilmiştir.

### Added
- **Hermes Dış Köprü Mimarisi (`widgets/hermes.js`):**
  - Ana overlay trafiğinden tamamen izole edilmiş, ayrı bir HTTPS portu (`HERMES_PORT=33339`) üzerinden çalışan bağımsız dış iletişim sunucusu (`/api/hermes`) devreye alındı.
  - **Ed25519 Pubkey İmza Doğrulaması:** Gelen her isteğin zaman damgası (`X-Hermes-Timestamp`), açık anahtarı (`X-Hermes-Pubkey`) ve kriptografik imzası (`X-Hermes-Signature`) doğrulanmadan hiçbir uç noktaya erişim izni verilmez; Replay saldırılarına karşı 60 saniyelik zaman penceresi koruması eklendi.
  - **İnteraktif Terminal Pubkey Onayı:** Sisteme ilk kez bağlanmaya çalışan yabancı açık anahtarlar terminal üzerinde `E/H` onayı bekler ve onaylanan istemciler `auth/hermes_clients.json` dosyasına kalıcı olarak mühürlenir.
- **Canlı Kar Yağışı & Kış Etkinliği Overlay Sistemi (`/snowfall` & `/api/snow`):**
  - Discord sunucusundaki kış etkinliğiyle tam senkronize çalışan `/snowfall` tarayıcı kaynağı arayüzü eklendi.
  - Hermes üzerinden tetiklenen `SNOW_SCHEDULED` (yaklaşan fırtına sayacı/zamanlaması), `SNOW_START` (canlı fırtına başlatma), `SNOW_SURVIVOR` (sığınağa ulaşıp jeton ve çarpan kazanan kullanıcı bildirimi) ve `SNOW_STOP` (fırtına bitişi) olayları gerçek zamanlı olarak WebSocket istemcilerine yayınlanır.
- **Zero-Trust HTTPS & WSS Katmanı ve Otomatik Self-Signed Sertifika Üretimi:**
  - Yerel ağ ve VPN arayüzlerini (`127.0.0.1`, yerel LAN IP'leri ve hostname) SAN (Subject Alternative Name) olarak içeren 10 yıllık RSA-2048 TLS sertifikası (`auth/cert.pem`, `auth/key.pem`) ilk açılışta `openssl` ile otomatik üretilir.
  - **Cihaz Parmak İzi + PIN / Terminal Onaylı Oturumlar:** Tarayıcı veya OBS Browser Source üzerinden yapılan ilk bağlantılarda cihaz parmak izi hesaplanır, kullanıcıya bekleme ekranı (`templates/unauthorized.html`) gösterilir ve terminal üzerinden `E` veya 6 haneli PIN girilerek onaylanan cihazlara 30 günlük HMAC imzalı `nexus_session` çerezi tanımlanır.
- **Platform Duyarlı Cloudflare TLS Bypass (`got-scraping`):**
  - Linux ve Raspberry Pi (`process.platform !== 'darwin'`) ortamlarında ByNoGame API isteklerinin Cloudflare WAF (HTTP 403) engeline takılmaması için masaüstü Chrome TLS parmak izi enjeksiyonu eklendi.

### Changed
- **Gerçek Zamanlı WebSocket (`WSS`) Mimarisine Geçiş:** Polling (sürekli HTTP sorgulama) yükü kaldırılarak tüm bağışlar (`DONATE_NEW`), ödüller (`REWARD_NEW`), bağış barı (`DONATE_BAR_UPDATE`), Top 5 (`TOP5_UPDATE`), Valorant MMR (`VALORANT_UPDATE`), OBS durumu (`OBS_STATUS`) ve kar yağışı olayları tek bir WebSocket akışı (`INITIAL_SYNC` + anlık event paketleri) üzerinden birleştirildi.
- **OBS Tarayıcı Kaynağı URL'leri Sadeleştirildi:** Token karmaşası kaldırılarak `/valorant`, `/donates`, `/donate-bar`, `/top5`, `/rewards` ve `/snowfall` adresleri temiz URL yapısıyla doğrudan erişilebilir hale getirildi.
- `.env.example` ve `.gitignore` dosyaları Hermes, TLS sertifika dizini (`auth/`) ve yeni güvenlik parametrelerine göre yeniden düzenlendi.

### Breaking Changes
- Tüm HTTP ve WebSocket bağlantıları düz `HTTP/WS` yerine zorunlu şifreli `HTTPS/WSS` protokolüne taşınmıştır.
- Harici servislerin `/api/hermes/*` uç noktalarını kullanabilmesi için Ed25519 anahtar çiftiyle imzalanmış istek göndermesi ve Nexus terminalinden bir defaya mahsus onay alması zorunludur.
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