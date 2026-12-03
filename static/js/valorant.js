const VALO_API_URL = '/api/valorant';

// Rank adına göre bar rengi belirleme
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

async function updateValorantWidget() {
    try {
        const res = await fetch(VALO_API_URL);
        if (!res.ok) return;

        const payload = await res.json();
        if (!payload.success || !payload.data || !payload.data.ready) return;

        const data = payload.data;
        const widget = document.getElementById('valorant-widget');
        const iconEl = document.getElementById('rank-icon');
        const rankNameEl = document.getElementById('rank-name');
        const lastChangeEl = document.getElementById('last-change');
        const kpFillEl = document.getElementById('kp-bar-fill');
        const currentKpEl = document.getElementById('current-kp');

        // 1. Rank logosu
        if (data.icon && iconEl.src !== data.icon) {
            iconEl.src = data.icon;
        }

        // 2. Rank adı
        rankNameEl.innerText = data.rankName || 'Unranked';

        // 3. Son maç KP değişimi (+ yeşil, - kırmızı)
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

        // 4. KP bar genişliği ve rengi (0 - 100 arası sınırla)
        const kpValue = Math.max(0, Math.min(100, Number(data.kp) || 0));
        kpFillEl.style.width = `${kpValue}%`;
        kpFillEl.style.background = getRankGradient(data.rankName);
        currentKpEl.innerText = kpValue;

        // Widget'ı görünür yap
        widget.classList.remove('hidden');
    } catch (err) {
        console.error('Valorant widget güncelleme hatası:', err);
    }
}

// İlk açılışta hemen çek, ardından 15 saniyede bir güncelle
updateValorantWidget();
setInterval(updateValorantWidget, 15000);