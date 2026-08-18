# Changelog

Nexus projesindeki tüm önemli değişiklikler bu dosyada belgelenecektir.

Bu proje [Semantic Versioning](https://semver.org/lang/tr/) standardına uymaktadır.

---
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
