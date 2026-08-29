const API_URL = '/api/rewards';
const DEFAULT_SOUND_PATH = '/static/sounds/reward.mp3';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Türkçe karakterleri temizler, boşlukları ve tireleri alt tireye (_) dönüştürür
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
    activeAudio.volume = 1.0;

    let hasFallenBack = false;

    const stopAfterDuration = (soundObj) => {
        setTimeout(() => {
            if (soundObj) {
                soundObj.pause();
                soundObj.currentTime = 0;
            }
        }, 3000);
    };

    activeAudio.onerror = () => {
        if (!hasFallenBack) {
            hasFallenBack = true;
            activeAudio = new Audio(DEFAULT_SOUND_PATH);
            activeAudio.volume = 1.0;
            activeAudio.play().catch(err => console.warn("[REWARD] Varsayılan ses engeli:", err));
            stopAfterDuration(activeAudio);
        }
    };

    activeAudio.play()
        .then(() => stopAfterDuration(activeAudio))
        .catch(err => {
            console.warn(`[REWARD] ${customSoundPath} başlatılamadı:`, err);
        });
}

async function startRewardLoop() {
    while (true) {
        try {
            const res = await fetch(API_URL, {
                method: 'GET'
            });

            if (res.ok) {
                const payload = await res.json();

                if (payload.success && payload.data && payload.data.length > 0) {
                    await processReward(payload.data[0]);
                    await sleep(2000);
                    continue;
                }
            }
        } catch (error) {
            console.error("Ödül döngü hatası:", error);
        }

        await sleep(3000);
    }
}

async function processReward(reward) {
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

    try {
        await fetch(API_URL, {
            method: 'DELETE',
            headers: {
                'id': String(reward.id)
            }
        });
    } catch (err) {
        console.error("Ödül silme hatası:", err);
    }

    await sleep(5000);

    if (box) box.classList.add('hidden');
}

startRewardLoop();