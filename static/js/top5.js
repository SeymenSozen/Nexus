const TOP5_API_URL = '/api/top5';
const DISPLAY_DURATION_MS = 10000;

let lastSnapshot = null;
let hideTimeout = null;
let ws = null;
let reconnectTimer = null;

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function renderList(listEl, donors) {
    listEl.innerHTML = donors.map(donor => {
        const safeNick = escapeHtml(donor.nick);
        const formattedAmount = Number(donor.totalAmount || 0).toLocaleString('tr-TR');
        return `
            <li class="top5-item rank-${donor.rank}">
                <div class="donor-left">
                    <span class="rank-badge">${donor.rank}</span>
                    <span class="donor-nick">${safeNick}</span>
                </div>
                <span class="donor-amount">${formattedAmount} TL</span>
            </li>
        `;
    }).join('');
}

function showWidgetFor10Seconds(widget) {
    if (hideTimeout) {
        clearTimeout(hideTimeout);
    }

    widget.classList.remove('hidden', 'pulse-update');
    void widget.offsetWidth;
    widget.classList.add('pulse-update');

    setTimeout(() => widget.classList.remove('pulse-update'), 1500);

    hideTimeout = setTimeout(() => {
        widget.classList.add('hidden');
    }, DISPLAY_DURATION_MS);
}

function handleTop5Data(title, donors, isSilentInitial = false) {
    if (!Array.isArray(donors)) return;

    const widget = document.getElementById('top5-widget');
    const titleEl = document.getElementById('top5-title');
    const listEl = document.getElementById('top5-list');

    if (title && titleEl) {
        titleEl.innerText = title;
    }

    const currentSnapshot = JSON.stringify(donors);

    if (lastSnapshot === null || isSilentInitial) {
        lastSnapshot = currentSnapshot;
        if (donors.length > 0 && listEl) {
            renderList(listEl, donors);
        }
        return;
    }

    if (currentSnapshot !== lastSnapshot && donors.length > 0) {
        lastSnapshot = currentSnapshot;
        if (listEl) renderList(listEl, donors);
        if (widget) showWidgetFor10Seconds(widget);
    }
}

async function fetchTop5Fallback() {
    try {
        const res = await fetch(TOP5_API_URL, {
            credentials: 'same-origin'
        });
        if (!res.ok) return;

        const payload = await res.json();
        if (payload.success && Array.isArray(payload.data)) {
            handleTop5Data(payload.title, payload.data, lastSnapshot === null);
        }
    } catch (err) {
        console.error('[Top5] REST fallback hatası:', err);
    }
}

function connectWebSocket() {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('[Top5] WSS bağlantısı kuruldu.');
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);

            if (msg.event === 'INITIAL_SYNC' && msg.data?.top5) {
                handleTop5Data(msg.data.top5.title, msg.data.top5.list, lastSnapshot === null);
            } else if (msg.event === 'TOP5_UPDATE' && msg.data) {
                handleTop5Data(msg.data.title, msg.data.data, false);
            }
        } catch (err) {
            console.error('[Top5] WS mesaj çözümleme hatası:', err);
        }
    };

    ws.onclose = (event) => {
        if (event.code === 1008 || event.code === 4001 || event.code === 4003) {
            console.error('[Top5] Yetkilendirme reddedildi, yeniden bağlanma durduruldu.');
            return;
        }
        console.warn('[Top5] WSS bağlantısı kapandı. 3 saniye içinde yeniden bağlanılıyor...');
        reconnectTimer = setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = (err) => {
        console.error('[Top5] WSS hatası:', err);
        ws.close();
    };
}

connectWebSocket();
fetchTop5Fallback();