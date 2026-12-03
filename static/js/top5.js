const TOP5_API_URL = '/api/top5';
const DISPLAY_DURATION_MS = 10000; // Bağış geldiğinde 10 saniye ekranda kalır

let lastSnapshot = null;
let hideTimeout = null;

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

async function checkTop5Updates() {
    try {
        const res = await fetch(TOP5_API_URL);
        if (!res.ok) return;

        const payload = await res.json();
        if (!payload.success || !Array.isArray(payload.data)) return;

        const widget = document.getElementById('top5-widget');
        const titleEl = document.getElementById('top5-title');
        const listEl = document.getElementById('top5-list');

        if (payload.title) {
            titleEl.innerText = payload.title;
        }

        const currentSnapshot = JSON.stringify(payload.data);

        // İlk açılışta mevcut listeyi sessizce kaydet (ekranı boğmamak için gizli kalır)
        if (lastSnapshot === null) {
            lastSnapshot = currentSnapshot;
            if (payload.data.length > 0) {
                renderList(listEl, payload.data);
            }
            return;
        }

        // Yeni bağış geldiğinde (liste veya tutarlar değiştiğinde) güncelle ve 10 sn göster
        if (currentSnapshot !== lastSnapshot && payload.data.length > 0) {
            lastSnapshot = currentSnapshot;
            renderList(listEl, payload.data);
            showWidgetFor10Seconds(widget);
        }
    } catch (err) {
        console.error('Top 5 widget güncelleme hatası:', err);
    }
}

checkTop5Updates();
setInterval(checkTop5Updates, 3000);