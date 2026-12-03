const BAR_API_URL = '/api/donate-bar';

let lastKnownAmount = null;

async function updateDonateBar() {
    try {
        const res = await fetch(BAR_API_URL);
        if (!res.ok) return;

        const payload = await res.json();
        if (!payload.success || !payload.data) return;

        const data = payload.data;

        const targetTextEl = document.getElementById('target-text');
        const currentAmountEl = document.getElementById('current-amount');
        const targetAmountEl = document.getElementById('target-amount');
        const percentageBadgeEl = document.getElementById('percentage-badge');
        const progressShellEl = document.getElementById('progress-shell');
        const progressBarEl = document.getElementById('progress-bar');

        // 1. Renk ve animasyon ayarlarını .env verisine göre uygula
        if (data.color) {
            document.documentElement.style.setProperty('--bar-color', data.color);
        }

        if (data.animation) {
            progressBarEl.classList.add('progress-bar-striped', 'progress-bar-animated');
        } else {
            progressBarEl.classList.remove('progress-bar-striped', 'progress-bar-animated');
        }

        // 2. Metin ve tutarları güncelle
        targetTextEl.innerText = data.targetText || 'Bağış Hedefi';
        currentAmountEl.innerText = data.currentAmount.toLocaleString('tr-TR');
        targetAmountEl.innerText = data.targetAmount.toLocaleString('tr-TR');
        percentageBadgeEl.innerText = `(%${Math.floor(data.percentage)})`;

        // 3. Bar genişliğini ayarla
        progressBarEl.style.width = `${data.percentage}%`;
        progressBarEl.setAttribute('aria-valuenow', data.percentage);

        // 4. Tutar arttıysa (ilk açılış hariç) parlama animasyonunu tetikle
        if (lastKnownAmount !== null && data.currentAmount > lastKnownAmount) {
            triggerGlowEffect(progressShellEl, progressBarEl);
        }

        lastKnownAmount = data.currentAmount;

    } catch (err) {
        console.error('Donate Bar güncelleme hatası:', err);
    }
}

function triggerGlowEffect(shell, bar) {
    shell.classList.remove('glow-update');
    bar.classList.remove('glow-update');

    // Reflow tetikleyerek animasyonun art arda gelen bağışlarda da sıfırdan çalışmasını sağla
    void shell.offsetWidth;

    shell.classList.add('glow-update');
    bar.classList.add('glow-update');

    setTimeout(() => {
        shell.classList.remove('glow-update');
        bar.classList.remove('glow-update');
    }, 1500);
}

// İlk açılışta hemen doldur, ardından 3 saniyede bir kontrol et
updateDonateBar();
setInterval(updateDonateBar, 3000);