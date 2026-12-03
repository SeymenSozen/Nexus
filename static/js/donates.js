const API_URL = '/api/donates';

// ==========================================
// AYARLAR
// ==========================================
const ALERT_DURATION_SECONDS = 10; // Ekranda kalma ve müzik çalma süresi (10 saniye)
const SOUND_VOLUME = 0.8;          // Ses seviyesi (0.0 ile 1.0 arası)
// ==========================================

const alertSound = new Audio('/static/sounds/donate.mp3');
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

async function startDonateLoop() {
    while (true) {
        try {
            const res = await fetch(API_URL, {
                method: 'GET',
                headers: { 'scope': 'pending' }
            });

            if (res.ok) {
                const payload = await res.json();

                if (payload.success && payload.data && payload.data.length > 0) {
                    await processDonate(payload.data[0]);
                    await sleep(1500);
                    continue;
                }
            }
        } catch (error) {
            console.error("Bağış döngüsü hatası:", error);
        }

        await sleep(3000);
    }
}

async function processDonate(donate) {
    const alertBox = document.getElementById('donate-alert');
    const gifImg = document.getElementById('donate-gif');
    const sentenceEl = document.getElementById('donate-sentence');

    // 1. GIF'i her bağışta baştan başlat
    gifImg.src = `/static/img/donate.gif?t=${Date.now()}`;

    // 2. Birleşik cümleyi oluştur
    const safeNick = escapeHtml(donate.nick || 'Anonim');
    const safeAmount = escapeHtml(`${donate.amount || 0} TL`);
    const rawMsg = (donate.message || '').trim();

    if (rawMsg.length > 0) {
        const safeMsg = escapeHtml(rawMsg);
        sentenceEl.innerHTML = `<span class="highlight-nick">${safeNick}</span> az önce <span class="highlight-amount">${safeAmount}</span> gönderdi ve <span class="highlight-message">"${safeMsg}"</span> diyor.`;
    } else {
        sentenceEl.innerHTML = `<span class="highlight-nick">${safeNick}</span> az önce <span class="highlight-amount">${safeAmount}</span> gönderdi!`;
    }

    // 3. Kuyruktan (pending) sil
    try {
        await fetch(API_URL, {
            method: 'DELETE',
            headers: {
                'scope': 'pending',
                'id': String(donate.id)
            }
        });
    } catch (err) {
        console.error("Silme hatası:", err);
    }

    // 4. Ekrana getir ve sesi başlat
    alertBox.classList.add('show');

    alertSound.pause();
    alertSound.currentTime = 0;
    alertSound.volume = SOUND_VOLUME;
    alertSound.play().catch(err => console.log("Ses oynatma uyarısı:", err));

    // 5. 10 saniye boyunca ekranda tut ve sesi çal
    await sleep(ALERT_DURATION_SECONDS * 1000);

    // 6. Ekrandan gizle ve sesi durdur
    alertBox.classList.remove('show');
    alertSound.pause();
    alertSound.currentTime = 0;
}

startDonateLoop();