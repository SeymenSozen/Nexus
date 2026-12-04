const API_URL = '/api/rewards';
const DEFAULT_SOUND_PATH = '/static/sounds/reward.mp3';

const REWARD_DURATION_SECONDS = 5;
const COOLDOWN_SECONDS = 2;
const SOUND_DURATION_MS = 3000;
const SOUND_VOLUME = 1.0;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const rewardQueue = [];
const processedIds = new Set();
let isProcessingQueue = false;
let ws = null;
let reconnectTimer = null;

function formatSlug(text) {
    const trMap = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'i': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'Ç': 'c', 'Ğ': 'g', 'İ': 'i', 'Ö': 'o', 'Ş': 's', 'Ü': 'u' };
    return (text || '')
        .replace(/[çğışöüÇĞİŞÖÜ]/g, match => trMap[match] || match)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
}

function playRewardSound(title) {
    const slug = formatSlug(title);
    const customSoundPath = `/static/sounds/${slug}.mp3`;

    let activeAudio = new Audio(customSoundPath);
    activeAudio.volume = SOUND_VOLUME;

    let hasFallenBack = false;

    const stopAfterDuration = (soundObj) => {
        setTimeout(() => {
            if (soundObj) {
                soundObj.pause();
                soundObj.currentTime = 0;
            }
        }, SOUND_DURATION_MS);
    };

    activeAudio.onerror = () => {
        if (!hasFallenBack) {
            hasFallenBack = true;
            activeAudio = new Audio(DEFAULT_SOUND_PATH);
            activeAudio.volume = SOUND_VOLUME;
            activeAudio.play().catch(err => console.warn('[Rewards] Varsayılan ses engeli:', err));
            stopAfterDuration(activeAudio);
        }
    };

    activeAudio.play()
        .then(() => stopAfterDuration(activeAudio))
        .catch(err => {
            console.warn(`[Rewards] ${customSoundPath} başlatılamadı:`, err);
        });
}

function enqueueReward(reward) {
    if (!reward || !reward.id) return;
    if (processedIds.has(reward.id) || rewardQueue.some(item => item.id === reward.id)) {
        return;
    }
    rewardQueue.push(reward);
    processQueueLoop();
}

async function processQueueLoop() {
    if (isProcessingQueue) return;
    isProcessingQueue = true;

    while (rewardQueue.length > 0) {
        const currentReward = rewardQueue.shift();
        processedIds.add(currentReward.id);

        await showRewardAlert(currentReward);

        if (rewardQueue.length > 0) {
            await sleep(COOLDOWN_SECONDS * 1000);
        }
    }

    isProcessingQueue = false;
}

async function acknowledgeReward(rewardId) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            action: 'ACK_REWARD',
            id: String(rewardId)
        }));
        return;
    }

    try {
        await fetch(API_URL, {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: {
                'id': String(rewardId)
            }
        });
    } catch (err) {
        console.error('[Rewards] REST silme hatası:', err);
    }
}

async function showRewardAlert(reward) {
    const box = document.getElementById('reward-box');
    const userEl = document.getElementById('username');
    const titleEl = document.getElementById('title');
    const bodyEl = document.getElementById('reward-body');
    const inputEl = document.getElementById('input');

    if (userEl) userEl.innerText = reward.username || 'Anonim';
    if (titleEl) titleEl.innerText = reward.title || 'Ödül';

    const hasValidMessage = reward.input && reward.input.trim() !== '' && reward.input !== 'None';
    if (bodyEl && inputEl) {
        if (hasValidMessage) {
            inputEl.innerText = `"${reward.input}"`;
            bodyEl.style.display = 'flex';
        } else {
            inputEl.innerText = '';
            bodyEl.style.display = 'none';
        }
    }

    playRewardSound(reward.title);

    if (box) box.classList.remove('hidden');

    await acknowledgeReward(reward.id);

    await sleep(REWARD_DURATION_SECONDS * 1000);

    if (box) box.classList.add('hidden');
}

async function fetchPendingRewardsFallback() {
    try {
        const res = await fetch(API_URL, {
            method: 'GET',
            credentials: 'same-origin'
        });
        if (!res.ok) return;

        const payload = await res.json();
        if (payload.success && Array.isArray(payload.data)) {
            payload.data.forEach(enqueueReward);
        }
    } catch (err) {
        console.error('[Rewards] REST fallback hatası:', err);
    }
}

function connectWebSocket() {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('[Rewards] WSS bağlantısı kuruldu.');
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);

            if (msg.event === 'INITIAL_SYNC' && Array.isArray(msg.data?.pendingRewards)) {
                msg.data.pendingRewards.forEach(enqueueReward);
            } else if (msg.event === 'REWARD_NEW' && msg.data) {
                enqueueReward(msg.data);
            } else if (msg.event === 'REWARD_ACKED' && msg.data?.id) {
                const idx = rewardQueue.findIndex(item => item.id === msg.data.id);
                if (idx !== -1) rewardQueue.splice(idx, 1);
                processedIds.add(msg.data.id);
            }
        } catch (err) {
            console.error('[Rewards] WS mesaj çözümleme hatası:', err);
        }
    };

    ws.onclose = (event) => {
        if (event.code === 1008 || event.code === 4001 || event.code === 4003) {
            console.error('[Rewards] Yetkilendirme reddedildi, yeniden bağlanma durduruldu.');
            return;
        }
        console.warn('[Rewards] WSS bağlantısı kapandı. 3 saniye içinde yeniden bağlanılıyor...');
        reconnectTimer = setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = (err) => {
        console.error('[Rewards] WSS hatası:', err);
        ws.close();
    };
}

connectWebSocket();
fetchPendingRewardsFallback();