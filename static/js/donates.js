const API_URL = '/api/donates';

// ==========================================
// AYARLAR
// ==========================================
const ALERT_DURATION_SECONDS = 10; // Ekranda kalma ve müzik çalma süresi (10 saniye)
const COOLDOWN_SECONDS = 1.5;      // İki bağış arasındaki bekleme süresi
const SOUND_VOLUME = 0.8;          // Ses seviyesi (0.0 ile 1.0 arası)
// ==========================================

const alertSound = new Audio('/static/sounds/donate.mp3');
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const donateQueue = [];
const processedIds = new Set();
let isProcessingQueue = false;
let ws = null;
let reconnectTimer = null;

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function enqueueDonate(donate) {
    if (!donate || !donate.id) return;
    if (processedIds.has(donate.id) || donateQueue.some(item => item.id === donate.id)) {
        return;
    }
    donateQueue.push(donate);
    processQueueLoop();
}

async function processQueueLoop() {
    if (isProcessingQueue) return;
    isProcessingQueue = true;

    while (donateQueue.length > 0) {
        const currentDonate = donateQueue.shift();
        processedIds.add(currentDonate.id);

        await showDonateAlert(currentDonate);

        if (donateQueue.length > 0) {
            await sleep(COOLDOWN_SECONDS * 1000);
        }
    }

    isProcessingQueue = false;
}

async function acknowledgeDonate(donateId) {
    // 1. Öncelikle aktif WebSocket üzerinden ACK gönder
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            action: 'ACK_DONATE',
            id: String(donateId)
        }));
        return;
    }

    // 2. WS o an kapalıysa REST API üzerinden Cookie oturumuyla sil
    try {
        await fetch(API_URL, {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                'scope': 'pending',
                'id': String(donateId)
            }
        });
    } catch (err) {
        console.error('[Donates] REST silme hatası:', err);
    }
}

async function showDonateAlert(donate) {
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

    // 3. Sunucudaki pending listesinden düşür (ACK)
    await acknowledgeDonate(donate.id);

    // 4. Ekrana getir ve sesi başlat
    alertBox.classList.add('show');

    alertSound.pause();
    alertSound.currentTime = 0;
    alertSound.volume = SOUND_VOLUME;
    alertSound.play().catch(err => console.log('[Donates] Ses oynatma uyarısı:', err));

    // 5. 10 saniye boyunca ekranda tut ve sesi çal
    await sleep(ALERT_DURATION_SECONDS * 1000);

    // 6. Ekrandan gizle ve sesi durdur
    alertBox.classList.remove('show');
    alertSound.pause();
    alertSound.currentTime = 0;
}

// REST API üzerinden ilk/yedek senkronizasyon (HttpOnly Cookie ile)
async function fetchPendingFallback() {
    try {
        const res = await fetch(API_URL, {
            method: 'GET',
            credentials: 'same-origin',
            headers: {
                'scope': 'pending'
            }
        });
        if (!res.ok) return;

        const payload = await res.json();
        if (payload.success && Array.isArray(payload.data)) {
            payload.data.forEach(enqueueDonate);
        }
    } catch (err) {
        console.error('[Donates] REST fallback hatası:', err);
    }
}

function connectWebSocket() {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('[Donates] WSS bağlantısı kuruldu.');
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);

            if (msg.event === 'INITIAL_SYNC' && Array.isArray(msg.data?.pendingDonates)) {
                msg.data.pendingDonates.forEach(enqueueDonate);
            } else if (msg.event === 'DONATE_NEW' && msg.data) {
                enqueueDonate(msg.data);
            } else if (msg.event === 'DONATE_ACKED' && msg.data?.id) {
                const idx = donateQueue.findIndex(item => item.id === msg.data.id);
                if (idx !== -1) donateQueue.splice(idx, 1);
                processedIds.add(msg.data.id);
            }
        } catch (err) {
            console.error('[Donates] WS mesaj çözümleme hatası:', err);
        }
    };

    ws.onclose = (event) => {
        if (event.code === 1008 || event.code === 4001 || event.code === 4003) {
            console.error('[Donates] Yetkilendirme reddedildi, yeniden bağlanma durduruldu.');
            return;
        }
        console.warn('[Donates] WSS bağlantısı kapandı. 3 saniye içinde yeniden bağlanılıyor...');
        reconnectTimer = setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = (err) => {
        console.error('[Donates] WSS hatası:', err);
        ws.close();
    };
}

connectWebSocket();
fetchPendingFallback();