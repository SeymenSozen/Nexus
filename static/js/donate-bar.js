const BAR_API_URL = '/api/donate-bar';

let lastKnownAmount = null;
let ws = null;
let reconnectTimer = null;

function renderDonateBar(data) {
    if (!data) return;

    const targetTextEl = document.getElementById('target-text');
    const currentAmountEl = document.getElementById('current-amount');
    const targetAmountEl = document.getElementById('target-amount');
    const percentageBadgeEl = document.getElementById('percentage-badge');
    const progressShellEl = document.getElementById('progress-shell');
    const progressBarEl = document.getElementById('progress-bar');

    if (data.color) {
        document.documentElement.style.setProperty('--bar-color', data.color);
    }

    if (data.animation) {
        progressBarEl.classList.add('progress-bar-striped', 'progress-bar-animated');
    } else {
        progressBarEl.classList.remove('progress-bar-striped', 'progress-bar-animated');
    }

    targetTextEl.innerText = data.targetText || 'Bağış Hedefi';
    currentAmountEl.innerText = data.currentAmount.toLocaleString('tr-TR');
    targetAmountEl.innerText = data.targetAmount.toLocaleString('tr-TR');
    percentageBadgeEl.innerText = `(%${Math.floor(data.percentage)})`;

    progressBarEl.style.width = `${data.percentage}%`;
    progressBarEl.setAttribute('aria-valuenow', data.percentage);

    if (lastKnownAmount !== null && data.currentAmount > lastKnownAmount) {
        triggerGlowEffect(progressShellEl, progressBarEl);
    }

    lastKnownAmount = data.currentAmount;
}

function triggerGlowEffect(shell, bar) {
    shell.classList.remove('glow-update');
    bar.classList.remove('glow-update');

    void shell.offsetWidth;

    shell.classList.add('glow-update');
    bar.classList.add('glow-update');

    setTimeout(() => {
        shell.classList.remove('glow-update');
        bar.classList.remove('glow-update');
    }, 1500);
}

async function fetchDonateBarFallback() {
    try {
        const res = await fetch(BAR_API_URL, {
            credentials: 'same-origin'
        });
        if (!res.ok) return;

        const payload = await res.json();
        if (payload.success && payload.data) {
            renderDonateBar(payload.data);
        }
    } catch (err) {
        console.error('[DonateBar] REST fallback hatası:', err);
    }
}

function connectWebSocket() {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('[DonateBar] WSS bağlantısı kuruldu.');
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);

            if (msg.event === 'INITIAL_SYNC' && msg.data?.donateBar) {
                renderDonateBar(msg.data.donateBar);
            } else if (msg.event === 'DONATE_BAR_UPDATE' && msg.data) {
                renderDonateBar(msg.data);
            }
        } catch (err) {
            console.error('[DonateBar] WS mesaj çözümleme hatası:', err);
        }
    };

    ws.onclose = (event) => {
        if (event.code === 1008 || event.code === 4001 || event.code === 4003) {
            console.error('[DonateBar] Yetkilendirme reddedildi, yeniden bağlanma durduruldu.');
            return;
        }
        console.warn('[DonateBar] WSS bağlantısı kapandı. 3 saniye içinde yeniden bağlanılıyor...');
        reconnectTimer = setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = (err) => {
        console.error('[DonateBar] WSS hatası:', err);
        ws.close();
    };
}

connectWebSocket();
fetchDonateBarFallback();