# 🚀 Nexus Widget API

---

## 📌 Proje Hakkında

**Nexus**, içerik üreticilerinin ve canlı yayıncıların OBS (Browser Source) ortamlarında kullandıkları widget'ları tek bir merkezden yönetmelerini, verileri güvenle işlemelerini ve anlık olarak ekrana yansıtmalarını sağlayan modern bir backend servisidir.

Node.js ve Express altyapısı kullanılarak sıfırdan geliştirilmiş olup, hafif yapısı ve minimal bağımlılık felsefesiyle tasarlanmıştır.

---

## ✨ Özellikler

* ⚡ **Hızlı ve Hafif:** Express.js gücüyle optimize edilmiş mimari.
* 💳 **ByNoGame Entegrasyonu:** Bağış verilerini sayfalama (pagination) desteğiyle eksiksiz ve otomatik çekme altyapısı.
* 🎭 **Dinamik İsim ve Metin Maskeleme:** `.env` üzerinden yayıncı gizliliği için isimleri ve mesaj içeriklerini otomatik filtreleme/değiştirme.
* 📅 **Gelişmiş Tarih Filtreleme:** Belirli bir başlangıç (`START_DATE`) ve isteğe bağlı bitiş (`END_DATE`) tarihine göre verileri süzme, 24+ saat kesintisiz çalışma desteği.
* 🔒 **CORS Desteği:** OBS ve harici web arayüzleri ile sorunsuz entegrasyon.
* 🎨 **Renkli Terminal Logları:** `picocolors` ile şık ve kategorize edilmiş durum çıktıları.
* ⚙️ **Çevresel Konfigürasyon:** `.env` desteği ile esnek port, host ve API anahtarı yönetimi.
* 📡 **RESTful API:** Canlı durum takibi ve veri akışı için hazır endpoint'ler.

---

## 🛠️ Kullanılan Teknolojiler

* **Runtime:** Node.js
* **Framework:** Express.js
* **Environment Management:** Dotenv
* **Cross-Origin Resource Sharing:** CORS
* **CLI Styling:** Picocolors

---

## ⚙️ Kurulum ve Çalıştırma

1. **Repoyu klonlayın:**
```bash
git clone https://github.com/SeymenSozen/Nexus.git
cd Nexus

```


2. **Bağımlılıkları yükleyin:**
```bash
npm install

```


3. **Çevresel değişkenleri yapılandırın:**
`.env.example` dosyasını referans alarak `.env` dosyanızı oluşturun ve gerekli değerleri girin:
```bash
cp .env.example .env

```


4. **Sunucuyu başlatın:**
```bash
# Geliştirici modu (otomatik yeniden başlatma)
npm run dev

# Doğrudan çalıştırma
node server.js

```