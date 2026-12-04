const VALO_API_URL = '/api/valorant';

let ws = null;
let reconnectTimer = null;

function getRankGradient(rankName) {
    const r = (rankName || '').toLowerCase();
    if (r.includes('iron')) return 'linear-gradient(90deg, #52525b, #a1a1aa)';
    if (r.includes('bronze')) return 'linear-gradient(90deg, #92400e, #d97706)';
    if (r.includes('silver')) return 'linear-gradient(90deg, #94a3b8, #e2e8f0)';
    if (r.includes('gold')) return 'linear-gradient(90deg, #eab308, #fde047)';
    if (r.includes('platinum')) return 'linear-gradient(90deg, #06b6d4, #67e8f9)';
    if (r.includes('diamond')) return 'linear-gradient(90deg, #a855f7, #e879f9)';
    if (r.includes('ascendant')) return 'linear-gradient(90deg, #10b981, #6ee7b7)';
    if (r.includes('immortal')) return 'linear-gradient(90deg, #e11d48, #fb7185)';
    if (r.includes('radiant')) return 'linear-gradient(90deg, #fef08a, #ffffff)';
    return 'linear-gradient(90deg, #00f2fe, #4facfe)';
}

function renderValorantWidget(data) {
    if (!data || !data.ready) return;

    const widget = document.getElementById('valorant-widget');
    const iconEl = document.getElementById('rank-icon');
    const rankNameEl = document.getElementById('rank-name');
    const lastChangeEl = document.getElementById('last-change');
    const kpFillEl = document.getElementById('kp-bar-fill');
    const currentKpEl = document.getElementById('current-kp');

    if (data.icon && iconEl.src !== data.icon) {
        iconEl.src = data.icon;
    }

    rankNameEl.innerText = data.rankName || 'Unranked';

    const diff = Number(data.lastGameChange) || 0;
    lastChangeEl.classList.remove('positive', 'negative', 'neutral');

    if (diff > 0) {
        lastChangeEl.innerText = `+${diff} KP`;
        lastChangeEl.classList.add('positive');
    } else if (diff < 0) {
        lastChangeEl.innerText = `${diff} KP`;
        lastChangeEl.classList.add('negative');
    } else {
        lastChangeEl.innerText = `0 KP`;
        lastChangeEl.classList.add('neutral');
    }

    const kpValue = Math.max(0, Math.min(100, Number(data.kp) || 0));
    kpFillEl.style.width = `${kpValue}%`;
    kpFillEl.style.background = getRankGradient(data.rankName);
    currentKpEl.innerText = kpValue;

    widget.classList.remove('hidden');
}

async function fetchValorantFallback() {
    try {
        const res = await fetch(VALO_API_URL, {
            credentials: 'same-origin'
        });
        if (!res.ok) return;

        const payload = await res.json();
        if (payload.success && payload.data) {
            renderValorantWidget(payload.data);
        }
    } catch (err) {
        console.error('[Valorant] REST fallback hatası:', err);
    }
}

function connectWebSocket() {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('[Valorant] WSS bağlantısı kuruldu.');
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);

            if (msg.event === 'INITIAL_SYNC' && msg.data?.valorant) {
                renderValorantWidget(msg.data.valorant);
            } else if (msg.event === 'VALORANT_UPDATE' && msg.data) {
                renderValorantWidget(msg.data);
            }
        } catch (err) {
            console.error('[Valorant] WS mesaj çözümleme hatası:', err);
        }
    };

    ws.onclose = (event) => {
        if (event.code === 1008 || event.code === 4001 || event.code === 4003) {
            console.error('[Valorant] Yetkilendirme reddedildi, yeniden bağlanma durduruldu.');
            return;
        }
        console.warn('[Valorant] WSS bağlantısı kapandı. 3 saniye içinde yeniden bağlanılıyor...');
        reconnectTimer = setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = (err) => {
        console.error('[Valorant] WSS hatası:', err);
        ws.close();
    };
}

connectWebSocket();
fetchValorantFallback();