const params = new URLSearchParams(window.location.search);
const DENSITY = Math.max(0.2, Math.min(3.0, parseFloat(params.get('density')) || 1.0));
const TEST_MODE = params.get('test') === '1';

const canvas = document.getElementById('snow-canvas');
const ctx = canvas.getContext('2d');

let width = (canvas.width = window.innerWidth > 0 ? window.innerWidth : 1920);
let height = (canvas.height = window.innerHeight > 0 ? window.innerHeight : 1080);

window.addEventListener('resize', () => {
    if (window.innerWidth > 0) width = canvas.width = window.innerWidth;
    if (window.innerHeight > 0) height = canvas.height = window.innerHeight;
});

let isSnowing = TEST_MODE;
let masterAlpha = TEST_MODE ? 1 : 0;
let windPhase = 0;

const FLAKE_COUNT = Math.round(170 * DENSITY);
const flakes = [];

function createFineFlake(randomY = false) {
    const layer = Math.random() < 0.55 ? 0 : (Math.random() < 0.85 ? 1 : 2);

    const radius = layer === 0
        ? Math.random() * 0.7 + 0.5
        : layer === 1
            ? Math.random() * 0.9 + 1.0
            : Math.random() * 1.1 + 1.6;

    const speedY = layer === 0
        ? Math.random() * 0.65 + 0.45
        : layer === 1
            ? Math.random() * 0.95 + 0.85
            : Math.random() * 1.35 + 1.25;

    const opacity = layer === 0
        ? Math.random() * 0.28 + 0.18
        : layer === 1
            ? Math.random() * 0.32 + 0.35
            : Math.random() * 0.28 + 0.52;

    return {
        x: Math.random() * (width + 160) - 80,
        y: randomY ? Math.random() * height : -Math.random() * 60 - 5,
        radius,
        speedY,
        swaySpeed: Math.random() * 0.015 + 0.006,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: layer === 2 ? 0.95 : 0.55,
        opacity,
        layer
    };
}

if (TEST_MODE) {
    for (let i = 0; i < FLAKE_COUNT; i++) {
        flakes.push(createFineFlake(true));
    }
}

window.setSnowfall = function (active) {
    const nextState = Boolean(active);
    if (isSnowing === nextState) return;
    isSnowing = nextState;

    if (isSnowing) {
        while (flakes.length < FLAKE_COUNT) {
            flakes.push(createFineFlake(false));
        }
    }
};

// 1. Anlık WebSocket (WSS) Dinleyicisi
function connectWS() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}`);

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);

            if (msg.event === 'INITIAL_SYNC' && msg.data?.snowEvent) {
                window.setSnowfall(Boolean(msg.data.snowEvent.active));
            } else if (msg.event === 'SNOW_START') {
                window.setSnowfall(true);
            } else if (msg.event === 'SNOW_STOP') {
                window.setSnowfall(false);
            }
        } catch (_) {}
    };

    ws.onclose = () => {
        setTimeout(connectWS, 5000);
    };
}

// 2. 30 Saniyede Bir Yedek HTTP Kontrolü
async function pollSnowStatus() {
    if (TEST_MODE) return;
    try {
        const res = await fetch('/api/snow', { credentials: 'include' });
        if (res.ok) {
            const payload = await res.json();
            if (payload?.data && typeof payload.data.active === 'boolean') {
                window.setSnowfall(payload.data.active);
            }
        }
    } catch (_) {}
}

connectWS();
pollSnowStatus();
setInterval(pollSnowStatus, 30000);

// 3. İnce Kar Taneleri Render Döngüsü
function render() {
    ctx.clearRect(0, 0, width, height);

    if (isSnowing && masterAlpha < 1) {
        masterAlpha = Math.min(1, masterAlpha + 0.01);
    } else if (!isSnowing && masterAlpha > 0) {
        masterAlpha = Math.max(0, masterAlpha - 0.005);
    }

    windPhase += 0.004;
    const gentleWind = Math.sin(windPhase) * 0.45 + 0.22;

    for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i];
        f.swayPhase += f.swaySpeed;

        f.y += f.speedY;
        f.x += Math.cos(f.swayPhase) * f.swayAmp + gentleWind * (0.45 + f.layer * 0.25);

        if (f.y > height + 10) {
            if (isSnowing) {
                Object.assign(f, createFineFlake(false));
            } else {
                flakes.splice(i, 1);
                continue;
            }
        }

        if (f.x > width + 50) f.x = -30;
        if (f.x < -50) f.x = width + 30;

        const alpha = f.opacity * masterAlpha;
        if (alpha <= 0.01) continue;

        ctx.beginPath();
        ctx.fillStyle = `rgba(240, 249, 255, ${alpha})`;
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fill();
    }

    requestAnimationFrame(render);
}

render();