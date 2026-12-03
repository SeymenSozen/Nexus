Mevcut `README.md` dosyan `v1.1.0` döneminde kalmış; son eklediğin **OBS WebSocket kontrolü, Valorant canlı rank widget'ı, Donate Bar, Top 5 Bağışçı, Kick Channel Rewards** ve tüm **OBS Browser Source HTML rotaları** burada yer almıyor. Ayrıca artık kullanılmayan `START_DATE`/`END_DATE` ve maskeleme maddelerini çıkarıp güncel mimariyi yansıtan bir tablo eklemek çok daha profesyonel görünür.

Doğrudan kopyalayıp yapıştırabileceğin güncel `README.md` taslağı:

```markdown
# 🚀 Nexus Widget API

---

## 📌 Proje Hakkında

**Nexus**, içerik üreticilerinin ve canlı yayıncıların OBS (Browser Source) ortamlarında kullandıkları yayın widget'larını tek bir merkezden yönetmelerini, harici API verilerini güvenle işlemelerini ve anlık olarak ekrana yansıtmalarını sağlayan modern bir backend ve overlay servisidir.

Node.js ve Express altyapısı kullanılarak sıfırdan geliştirilmiş olup; düşük kaynak tüketimi, rate-limit koruması ve modüler widget mimarisiyle tasarlanmıştır.

---

## ✨ Özellikler

- 🎥 **OBS WebSocket Entegrasyonu:** `obs-websocket-js` üzerinden yayın (`isStreaming`) ve sahne durumunu canlı takip eder; yayın kapalıyken harici API isteklerini duraklatarak token ve rate-limit koruması sağlar.
- 💳 **ByNoGame Bağış & Hedef Sistemleri:**
  - Sayfalama (pagination) destekli canlı bağış kuyruğu ve sesli bildirim overlay'i (`/donates`).
  - Belirlenen başlangıç tarihinden itibaren toplanan bağışları hedef tutarla oranlayan canlı **Donate Bar** (`/donate-bar`).
  - En yüksek bağış yapan ilk 5 kişiyi dinamik olarak sıralayan **Top 5 Bağışçı** listesi (`/top5`).
- 🎁 **Kick Kanal Ödülleri (Channel Rewards):** Kick kanal puanı kullanımlarını kuyruğa alan, ödül adına özel ses dosyası arayan ve fallback ses motoruna sahip bildirim sistemi (`/rewards`).
- 🎮 **Valorant Canlı Rank / KP Takibi:** HenrikDev API v2 entegrasyonu ile anlık lig, KP, ELO ve son maç değişimini gösteren widget (`/valorant`).
- 📅 **Esnek Tarih Çözümleyici:** `"30 Kasım 2026"`, `"30.11.2026"` ve `"2026-11-30"` formatlarını otomatik tanıyan Türkçe tarih filtresi.
- 🎨 **İnteraktif Terminal & Renkli Loglar:** `picocolors` destekli kategorize edilmiş terminal çıktıları ve yayın kapalıyken manuel başlatma (`E/H`) / otomatik algılama kontrolü.

---

## 🖥️ OBS Browser Source Rotaları & API Uç Noktaları

| Widget / Modül | OBS Overlay Rotası | API Endpoint | Açıklama |
| :--- | :--- | :--- | :--- |
| **Sistem Durumu** | — | `GET /api/status` | Sunucu, OBS bağlantısı ve servislerin anlık durumu |
| **Canlı Bağışlar** | `/donates` | `GET / DELETE /api/donates` | Bekleyen ve geçmiş ByNoGame bağış kuyruğu |
| **Bağış Hedef Barı** | `/donate-bar` | `GET /api/donate-bar` | Hedef tutar, mevcut toplam ve yüzde bilgisi |
| **Top 5 Bağışçı** | `/top5` | `GET /api/top5` | Tarih filtreli en yüksek 5 bağışçı sıralaması |
| **Kick Ödülleri** | `/rewards` | `GET / POST / DELETE /api/rewards` | Kanal puanı ödül kuyruğu ve tetikleyici |
| **Valorant Rank** | `/valorant` | `GET /api/valorant` | Güncel lig, KP ve son maç MMR değişimi |
| **OBS Durumu** | — | `GET /api/obs` | Aktif sahne, yayın süresi ve kare kaybı verileri |

---

## 🛠️ Kullanılan Teknolojiler

- **Runtime:** Node.js (`>=18.0.0`)
- **Framework:** Express.js
- **OBS Entegrasyonu:** `obs-websocket-js`
- **Konfigürasyon & Güvenlik:** Dotenv, CORS
- **CLI Styling:** Picocolors

---

## ⚙️ Kurulum ve Çalıştırma

1. **Repoyu klonlayın:**
```bash
git clone [https://github.com/SeymenSozen/Nexus.git](https://github.com/SeymenSozen/Nexus.git)
cd Nexus

```

2. **Bağımlılıkları yükleyin:**

```bash
npm install

```

3. **Çevresel değişkenleri yapılandırın:**
`.env.example` dosyasını referans alarak `.env` dosyanızı oluşturun ve kendi API anahtarlarınızı girin:

```bash
cp .env.example .env

```

4. **Sunucuyu başlatın:**

```bash
# Geliştirici modu (otomatik yeniden başlatma)
npm run dev

# Doğrudan çalıştırma
npm start

```

```

Bu güncellemeden sonra `git add .`, `git commit -m "docs: update README and CHANGELOG for v1.4.0"` ve `git push` ile repoyu son haliyle yayınlayabilirsin!

```