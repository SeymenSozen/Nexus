# Changelog

Nexus projesindeki tüm önemli değişiklikler bu dosyada belgelenecektir.

Bu proje [Semantic Versioning](https://semver.org/lang/tr/) standardına uymaktadır.

---

## [1.0.0] - 2026-08-17

### Added (Eklenenler)
* Projenin temel Express.js altyapısı kuruldu.
* `server.js` üzerinden temel HTTP sunucusu ve `/api/status` endpoint'i eklendi.
* `.env` desteği ile dinamik `PORT` ve `HOST` yapılandırması sağlandı.
* Sıfır bağımlılık felsefesiyle terminal logları için `picocolors` entegrasyonu yapıldı.
* Geliştirme süreci için `nodemon` ve canlı ortam için `npm start` / `npm run dev` scriptleri tanımlandı.
* Profesyonel `README.md` dokümantasyonu projeye eklendi.