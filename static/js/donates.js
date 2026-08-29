const API_URL = '/api/donates';
const alertSound = new Audio('/static/sounds/donate.mp3');

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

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
                    
                    await sleep(3000);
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
    const box = document.getElementById('donate-box');

    // Metinleri aktar
    document.getElementById('nick').innerText = donate.nick || 'Anonim';
    document.getElementById('amount').innerText = donate.amount || '0';
    
    const msg = donate.message ? `"${donate.message}"` : '"..."';
    document.getElementById('message').innerText = msg;


    alertSound.currentTime = 0;
    alertSound.volume = 1.0;
    alertSound.play().catch(err => console.log("Ses oynatma uyarısı:", err));


    setTimeout(() => {
        alertSound.pause();
        alertSound.currentTime = 0;
    }, 3000);


    box.classList.remove('hidden');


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

    await sleep(7000);

    box.classList.add('hidden');
}

startDonateLoop();