const https = require('https');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const pc = require('picocolors');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { execFileSync } = require('child_process');
const { WebSocketServer, WebSocket } = require('ws');
const { OBSWebSocket } = require('obs-websocket-js');
const { createHermesBridge } = require('./widgets/hermes');

require('dotenv').config({ quiet: true });

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/static', express.static(path.join(__dirname, 'static')));

const HOST = process.env.HOST || os.hostname();
const PORT = Number(process.env.PORT) || 33330;
const API_KEY = process.env.API_KEY || 'none';
const LIMIT = Number(process.env.LIMIT) || 100;
const IGNORE_TEST_DONATES = process.env.IGNORE_TEST_DONATES === 'true';
const COUNT_TEST_DONATES = process.env.COUNT_TEST_DONATES === 'true';
const HERMES_ACTIVATE = (process.env.HERMES_ACTIVATE ?? process.env.USE_HERMES ?? 'true').toLowerCase() !== 'false';
const HERMES_PORT = Number(process.env.HERMES_PORT) || 33339;

// Donate Bar Ayarları
const DONATE_BAR_START_DATE = (process.env.DONATE_BAR_START_DATE || '').trim();
const DONATE_BAR_TARGET_TEXT = process.env.DONATE_BAR_TARGET_TEXT || 'Bağış Hedefi';
const DONATE_BAR_TARGET_AMOUNT = Number(process.env.DONATE_BAR_TARGET_AMOUNT) || 1000;
const DONATE_BAR_COLOR = process.env.DONATE_BAR_COLOR || '#00f2fe';
const DONATE_BAR_ANIMATION = process.env.DONATE_BAR_ANIMATION !== 'false';

// Top 5 Bağışçı Ayarları
const TOP5_START_DATE = (process.env.TOP5_START_DATE || '').trim();
const TOP5_TITLE = process.env.TOP5_TITLE || 'TOP 5 BAĞIŞÇI';

// OBS Ayarları
const OBS_STREAM_CHECK = process.env.OBS_STREAM_CHECK !== 'false';
const OBS_HOST = process.env.OBS_HOST || '192.168.1.103';
const OBS_PORT = process.env.OBS_PORT || 33335;
const OBS_PASSWORD = process.env.OBS_PASSWORD || '';
const OBS_URL = `ws://${OBS_HOST}:${OBS_PORT}`;
const OBS_CONNECT_TIMEOUT_MS = 10000;

// Valorant (HenrikDev) Ayarları
const HENRIK_API_KEY = process.env.HENRIK_API_KEY || '';
const VALO_REGION = process.env.VALO_REGION || 'eu';
const VALO_NAME = process.env.VALO_NAME || '';
const VALO_TAG = process.env.VALO_TAG || '';

if (!API_KEY || API_KEY === 'none') {
    console.error(pc.red("[!] Api key tanımlanmamış! sunucu başlatılamıyor..."));
    process.exit(1);
}

// ==========================================
// TLS SERTİFİKASI VE İÇ GÜVENLİK (auth/)
// ==========================================
const AUTH_DIR = path.join(__dirname, 'auth');
const SECRET_FILE_PATH = path.join(AUTH_DIR, 'nexus.secret');
const TRUSTED_DEVICES_PATH = path.join(AUTH_DIR, 'trusted_devices.json');
const CERT_PATH = path.join(AUTH_DIR, 'cert.pem');
const KEY_PATH = path.join(AUTH_DIR, 'key.pem');

function ensureAuthDir() {
    if (!fs.existsSync(AUTH_DIR)) {
        fs.mkdirSync(AUTH_DIR, { recursive: true, mode: 0o700 });
    }
}

function loadOrGenerateInternalSecret() {
    ensureAuthDir();
    if (fs.existsSync(SECRET_FILE_PATH)) {
        const existing = fs.readFileSync(SECRET_FILE_PATH, 'utf8').trim();
        if (existing.length >= 32) return existing;
    }
    const generated = crypto.createHash('sha256').update(crypto.randomBytes(64)).digest('hex');
    fs.writeFileSync(SECRET_FILE_PATH, generated + '\n', { encoding: 'utf8', mode: 0o600 });
    return generated;
}

function loadOrGenerateTLSCert() {
    ensureAuthDir();
    if (fs.existsSync(CERT_PATH) && fs.existsSync(KEY_PATH)) {
        const existingCert = fs.readFileSync(CERT_PATH, 'utf8');
        const existingKey = fs.readFileSync(KEY_PATH, 'utf8');
        if (existingCert.includes('BEGIN CERTIFICATE') && existingKey.includes('BEGIN')) {
            console.log(pc.green(`[TLS] Mevcut HTTPS sertifikası yüklendi (auth/cert.pem).`));
            return { cert: existingCert, key: existingKey };
        }
    }

    console.log(pc.yellow(`[TLS] Yerel ağ için self-signed HTTPS sertifikası üretiliyor...`));

    const sanEntries = [
        'DNS:localhost',
        `DNS:${HOST}`,
        `DNS:${os.hostname()}`,
        'IP:127.0.0.1'
    ];

    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
        for (const net of iface || []) {
            if (net.family === 'IPv4' && !net.internal) {
                sanEntries.push(`IP:${net.address}`);
            }
        }
    }

    const uniqueSan = Array.from(new Set(sanEntries)).join(',');

    execFileSync('openssl', [
        'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-days', '3650',
        '-nodes',
        '-keyout', KEY_PATH,
        '-out', CERT_PATH,
        '-subj', `/CN=${HOST}`,
        '-addext', `subjectAltName=${uniqueSan}`
    ], { stdio: 'ignore' });

    fs.chmodSync(CERT_PATH, 0o600);
    fs.chmodSync(KEY_PATH, 0o600);
    console.log(pc.green(`[TLS] HTTPS sertifikası oluşturuldu -> auth/cert.pem (${uniqueSan})`));

    return {
        cert: fs.readFileSync(CERT_PATH, 'utf8'),
        key: fs.readFileSync(KEY_PATH, 'utf8')
    };
}

const INTERNAL_SECRET = loadOrGenerateInternalSecret();
const tlsOptions = loadOrGenerateTLSCert();
const server = https.createServer(tlsOptions, app);

// ==========================================
// CİHAZ PARMAK İZİ (PUBKEY BENZERİ) & OTURUM YÖNETİMİ
// ==========================================
let trustedDevices = {};
if (fs.existsSync(TRUSTED_DEVICES_PATH)) {
    try {
        trustedDevices = JSON.parse(fs.readFileSync(TRUSTED_DEVICES_PATH, 'utf8'));
    } catch (_) {}
}

function saveTrustedDevices() {
    ensureAuthDir();
    fs.writeFileSync(TRUSTED_DEVICES_PATH, JSON.stringify(trustedDevices, null, 2), { mode: 0o600 });
}

function normalizeIp(rawIp) {
    if (!rawIp) return 'unknown';
    return rawIp.replace(/^::ffff:/, '');
}

function computeDeviceFingerprint(req) {
    const ip = normalizeIp(req.socket.remoteAddress);
    const ua = req.headers['user-agent'] || 'unknown-ua';
    const lang = req.headers['accept-language'] || 'unknown-lang';
    const secUa = req.headers['sec-ch-ua'] || '';
    const raw = `${ip}|${ua}|${lang}|${secUa}`;
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    return {
        ip,
        ua,
        fingerprint: hash,
        shortFp: `SHA256:${hash.slice(0, 12)}`
    };
}

function parseCookies(cookieHeader) {
    const list = {};
    if (!cookieHeader) return list;
    cookieHeader.split(';').forEach((cookie) => {
        const parts = cookie.split('=');
        const key = parts.shift().trim();
        if (key) list[key] = decodeURIComponent(parts.join('='));
    });
    return list;
}

function signSessionToken(deviceId, fingerprint) {
    const payload = `${deviceId}.${fingerprint}`;
    const sig = crypto.createHmac('sha256', INTERNAL_SECRET).update(payload).digest('hex');
    return `${payload}.${sig}`;
}

function verifySessionCookie(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies['nexus_session'];
    if (!token) return null;

    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [deviceId, fingerprint, providedSig] = parts;
    const expectedSig = crypto.createHmac('sha256', INTERNAL_SECRET).update(`${deviceId}.${fingerprint}`).digest('hex');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const deviceRecord = trustedDevices[deviceId];
    if (!deviceRecord || !deviceRecord.approved) return null;

    return deviceRecord;
}

// Bekleyen terminal onay kuyruğu
const pendingApprovals = new Map();
let activeTerminalApproval = null;
let hermesBridge = null;

function promptNextTerminalApproval() {
    if (activeTerminalApproval || isWaitingForUserPrompt) return;

    const nextEntry = Array.from(pendingApprovals.values()).find(item => item.status === 'pending');
    if (!nextEntry) return;

    activeTerminalApproval = nextEntry;
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    console.log(pc.bgBlue(pc.white(`\n [BAĞLANTI ONAYI GEREKLİ] `)));
    console.log(pc.cyan(`  Kaynak Adres : `) + pc.bold(pc.white(`${nextEntry.ip}:${nextEntry.port}`)));
    console.log(pc.cyan(`  Cihaz İzleri : `) + pc.gray(`${nextEntry.shortFp} (${nextEntry.ua.slice(0, 45)}...)`));
    console.log(pc.cyan(`  Onay Kodu    : `) + pc.bold(pc.yellow(nextEntry.pin)));

    rl.question(pc.yellow(`[?] Bağlantıya izin verilsin mi? (E veya ${nextEntry.pin} = Evet / H = Hayır): `), (answer) => {
        rl.close();
        const clean = answer.trim();

        if (clean.toLowerCase() === 'e' || clean === nextEntry.pin) {
            const deviceId = crypto.randomBytes(12).toString('hex');
            trustedDevices[deviceId] = {
                deviceId,
                approved: true,
                ip: nextEntry.ip,
                fingerprint: nextEntry.fingerprint,
                shortFp: nextEntry.shortFp,
                ua: nextEntry.ua,
                approvedAt: new Date().toISOString()
            };
            saveTrustedDevices();

            nextEntry.status = 'approved';
            nextEntry.deviceId = deviceId;
            console.log(pc.green(`[+] ONAYLANDI! ${nextEntry.ip} (${nextEntry.shortFp}) güvenilir cihazlara eklendi.`));
        } else {
            nextEntry.status = 'denied';
            console.log(pc.red(`[!] REDDEDİLDİ! ${nextEntry.ip} (${nextEntry.shortFp}) engellendi (403).`));
        }

        activeTerminalApproval = null;
        promptNextTerminalApproval();
    });
}

// ==========================================
// YETKİLENDİRME MIDDLEWARE'LERİ
// ==========================================
function requireApiAuth(req, res, next) {
    const sessionDevice = verifySessionCookie(req);
    if (sessionDevice) {
        req.trustedDevice = sessionDevice;
        return next();
    }

    const authHeader = req.headers['authorization'] || '';
    if (authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        const a = Buffer.from(token, 'utf8');
        const b = Buffer.from(INTERNAL_SECRET, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
            return next();
        }
        return res.status(403).json({ success: false, statusCode: 403, error: 'Forbidden: Geçersiz anahtar.' });
    }

    return res.status(401).json({ success: false, statusCode: 401, error: 'Unauthorized: Oturum onaylanmamış.' });
}

function requireOverlayAuth(req, res, next) {
    const sessionDevice = verifySessionCookie(req);
    if (sessionDevice) {
        return next();
    }

    const devInfo = computeDeviceFingerprint(req);
    const remotePort = req.socket.remotePort || 0;

    const existingApproved = Object.values(trustedDevices).find(
        d => d.approved && d.fingerprint === devInfo.fingerprint
    );

    if (existingApproved) {
        const cookieVal = signSessionToken(existingApproved.deviceId, existingApproved.fingerprint);
        res.cookie('nexus_session', cookieVal, {
            httpOnly: true,
            secure: true,
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000
        });
        return next();
    }

    let existingReq = Array.from(pendingApprovals.values()).find(
        item => item.fingerprint === devInfo.fingerprint && item.status === 'pending'
    );

    if (!existingReq) {
        const reqId = crypto.randomBytes(12).toString('hex');
        const pin = String(crypto.randomInt(100000, 999999));

        existingReq = {
            reqId,
            pin,
            ip: devInfo.ip,
            port: remotePort,
            fingerprint: devInfo.fingerprint,
            shortFp: devInfo.shortFp,
            ua: devInfo.ua,
            status: 'pending',
            deviceId: null,
            createdAt: Date.now()
        };

        pendingApprovals.set(reqId, existingReq);

        setTimeout(() => {
            const current = pendingApprovals.get(reqId);
            if (current && current.status === 'pending') {
                current.status = 'expired';
            }
        }, 60000);

        promptNextTerminalApproval();
    }

    return res.status(202).send(
        fs.readFileSync(path.join(__dirname, 'templates', 'unauthorized.html'), 'utf8')
            .replace("params.get('state') || 'pending'", `'pending'`)
            .replace("params.get('reqId') || ''", `'${existingReq.reqId}'`)
            .replace("params.get('pin') || ''", `'${existingReq.pin}'`)
    );
}

app.get('/api/auth/poll', (req, res) => {
    const reqId = String(req.query.reqId || '');
    const record = pendingApprovals.get(reqId);

    if (!record) {
        return res.status(404).json({ status: 'expired' });
    }

    if (record.status === 'approved' && record.deviceId) {
        const cookieVal = signSessionToken(record.deviceId, record.fingerprint);
        res.cookie('nexus_session', cookieVal, {
            httpOnly: true,
            secure: true,
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000
        });
        pendingApprovals.delete(reqId);
        return res.status(200).json({ status: 'approved' });
    }

    if (record.status === 'denied') {
        pendingApprovals.delete(reqId);
        return res.status(403).json({ status: 'denied' });
    }

    if (record.status === 'expired') {
        pendingApprovals.delete(reqId);
        return res.status(401).json({ status: 'expired' });
    }

    return res.status(202).json({ status: 'pending' });
});

// ==========================================
// WEBSOCKET SUNUCUSU (WSS - COOKIE / BEARER KORUMALI)
// ==========================================
const wss = new WebSocketServer({
    server,
    verifyClient: (info, done) => {
        const sessionDevice = verifySessionCookie(info.req);
        if (sessionDevice) {
            done(true);
            return;
        }

        const authHeader = info.req.headers['authorization'] || '';
        if (authHeader.startsWith('Bearer ')) {
            const token = authHeader.slice(7).trim();
            const a = Buffer.from(token, 'utf8');
            const b = Buffer.from(INTERNAL_SECRET, 'utf8');
            if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
                done(true);
                return;
            }
        }

        done(false, 401, 'Unauthorized: Cihaz onaylanmamış');
    }
});

function broadcastWS(event, data) {
    const packet = JSON.stringify({
        event,
        timestamp: new Date().toISOString(),
        data
    });

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(packet);
        }
    });
}

wss.on('connection', (ws, req) => {
    const clientIp = normalizeIp(req.socket.remoteAddress);
    console.log(pc.cyan(`[WSS] İstemci bağlandı (${clientIp}) | Aktif istemci: ${wss.clients.size}`));

    ws.send(JSON.stringify({
        event: 'INITIAL_SYNC',
        timestamp: new Date().toISOString(),
        data: {
            donateBar: getDonateBarPayload(),
            top5: {
                title: TOP5_TITLE,
                startDate: top5StartDate ? top5StartDate.toISOString() : null,
                list: getTop5Donors()
            },
            valorant: valorantState,
            snowEvent: hermesBridge ? hermesBridge.getSnowState() : { active: false },
            pendingDonates,
            pendingRewards
        }
    }));

    ws.on('message', (rawMsg) => {
        try {
            const msg = JSON.parse(rawMsg.toString());
            if (msg.action === 'ACK_DONATE' && msg.id) {
                pendingDonates = pendingDonates.filter(item => item.id !== msg.id);
                broadcastWS('DONATE_ACKED', { id: msg.id });
            } else if (msg.action === 'ACK_REWARD' && msg.id) {
                pendingRewards = pendingRewards.filter(item => item.id !== msg.id);
                lastRewardID = msg.id;
                broadcastWS('REWARD_ACKED', { id: msg.id });
            } else if (msg.action === 'PING') {
                ws.send(JSON.stringify({ event: 'PONG', timestamp: new Date().toISOString() }));
            }
        } catch (_) {
            ws.send(JSON.stringify({ event: 'ERROR', statusCode: 400, error: 'Bad Request: Geçersiz JSON formatı' }));
        }
    });

    ws.on('close', () => {
        console.log(pc.gray(`[WSS] İstemci ayrıldı (${clientIp}) | Aktif istemci: ${wss.clients.size}`));
    });
});

// ==========================================
// TARİH VE PAYLOAD YARDIMCILARI
// ==========================================
function parseFlexibleDate(dateStr) {
    if (!dateStr || dateStr.toLowerCase() === 'none') return null;

    const trMonths = {
        'ocak': 0, 'şubat': 1, 'subat': 1, 'mart': 2, 'nisan': 3,
        'mayıs': 4, 'mayis': 4, 'haziran': 5, 'temmuz': 6,
        'ağustos': 7, 'agustos': 7, 'eylül': 8, 'eylul': 8,
        'ekim': 9, 'kasım': 10, 'kasim': 10, 'aralık': 11, 'aralik': 11
    };

    const trMatch = dateStr.match(/^(\d{1,2})\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]+)\s+(\d{4})$/);
    if (trMatch) {
        const day = parseInt(trMatch[1], 10);
        const monthName = trMatch[2].toLocaleLowerCase('tr-TR');
        const year = parseInt(trMatch[3], 10);
        if (trMonths.hasOwnProperty(monthName)) {
            return new Date(year, trMonths[monthName], day);
        }
    }

    const dotMatch = dateStr.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
    if (dotMatch) {
        return new Date(parseInt(dotMatch[3], 10), parseInt(dotMatch[2], 10) - 1, parseInt(dotMatch[1], 10));
    }

    const isoMatch = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (isoMatch) {
        return new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10));
    }

    const fallback = new Date(dateStr);
    return isNaN(fallback.getTime()) ? null : fallback;
}

const barStartDate = parseFlexibleDate(DONATE_BAR_START_DATE);
if (barStartDate) barStartDate.setHours(0, 0, 0, 0);

const top5StartDate = parseFlexibleDate(TOP5_START_DATE);
if (top5StartDate) top5StartDate.setHours(0, 0, 0, 0);

function isAfterStartDate(dateObj, startObj) {
    return startObj ? (dateObj >= startObj) : true;
}

const fetchHeaders = {
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Origin": "https://www.bynogame.com",
    "Referer": "https://www.bynogame.com/"
};

// Linux / Raspberry Pi üzerinde Cloudflare TLS 403 engelini aşmak için got-scraping sarmalayıcısı
let gotScrapingFn = null;
let gotScrapingChecked = false;

async function fetchByNoGameJson(url) {
    if (process.platform !== 'darwin') {
        if (!gotScrapingChecked) {
            gotScrapingChecked = true;
            try {
                const mod = await import('got-scraping');
                gotScrapingFn = mod.gotScraping;
                console.log(pc.cyan(`[ByNoGame] Platform (${process.platform}): Cloudflare TLS bypass (got-scraping) aktif.`));
            } catch (_) {
                console.warn(pc.yellow(`[ByNoGame] got-scraping paketi bulunamadı, standart fetch kullanılıyor (npm i got-scraping önerilir).`));
            }
        }

        if (gotScrapingFn) {
            const response = await gotScrapingFn({
                url,
                method: 'GET',
                headers: fetchHeaders,
                headerGeneratorOptions: {
                    browsers: [{ name: 'chrome', minVersion: 120 }],
                    operatingSystems: ['macos', 'windows'],
                    devices: ['desktop'],
                    locales: ['tr-TR', 'en-US']
                },
                throwHttpErrors: false,
                timeout: { request: 15000 }
            });

            if (response.statusCode < 200 || response.statusCode >= 300) {
                return { ok: false, status: response.statusCode, data: null };
            }
            return { ok: true, status: response.statusCode, data: JSON.parse(response.body) };
        }
    }

    const res = await fetch(url, {
        method: 'GET',
        headers: fetchHeaders
    });
    if (!res.ok) {
        return { ok: false, status: res.status, data: null };
    }
    return { ok: true, status: res.status, data: await res.json() };
}

// Durum Değişkenleri
let lastDonateID = "";
let lastRewardID = "";
let donates = [];
let pendingDonates = [];
let pendingRewards = [];
let totalDonates = 0;

const donorTotalsMap = new Map();

function getTop5Donors() {
    return Array.from(donorTotalsMap.values())
        .sort((a, b) => b.totalAmount - a.totalAmount)
        .slice(0, 5)
        .map((item, idx) => ({
            rank: idx + 1,
            nick: item.nick,
            totalAmount: item.totalAmount,
            count: item.count
        }));
}

function getDonateBarPayload() {
    const percentage = DONATE_BAR_TARGET_AMOUNT > 0
        ? Math.min(100, Number(((totalDonates / DONATE_BAR_TARGET_AMOUNT) * 100).toFixed(2)))
        : 0;

    return {
        currentAmount: totalDonates,
        targetAmount: DONATE_BAR_TARGET_AMOUNT,
        targetText: DONATE_BAR_TARGET_TEXT,
        color: DONATE_BAR_COLOR,
        animation: DONATE_BAR_ANIMATION,
        percentage,
        startDate: barStartDate ? barStartDate.toISOString() : null,
        countTestDonates: COUNT_TEST_DONATES
    };
}

let valorantState = {
    ready: false,
    name: VALO_NAME,
    tag: VALO_TAG,
    tier: 0,
    rankName: 'Unranked',
    kp: 0,
    lastGameChange: 0,
    elo: 0,
    icon: '',
    lastUpdated: null
};

let forceRunWithoutStream = !OBS_STREAM_CHECK;
let isDonateLoopRunning = false;
let isValorantLoopRunning = false;
let obsAuthFailed = false;
let isWaitingForUserPrompt = false;
let onObsAutoReadyCallback = null;

let obsState = {
    connected: false,
    authFailed: false,
    isStreaming: false,
    isRecording: false,
    isReconnecting: false,
    currentScene: null,
    streamTimecode: '00:00:00.000',
    streamDurationMs: 0,
    skippedFrames: 0,
    totalFrames: 0,
    lastUpdated: null
};

const obs = new OBSWebSocket();
let obsPollInterval = null;
let obsReconnectTimeout = null;

function askOrAutoStart(query) {
    isWaitingForUserPrompt = true;
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    return new Promise((resolve) => {
        let settled = false;

        onObsAutoReadyCallback = () => {
            if (settled) return;
            settled = true;
            isWaitingForUserPrompt = false;
            onObsAutoReadyCallback = null;

            readline.clearLine(process.stdout, 0);
            readline.cursorTo(process.stdout, 0);
            rl.close();
            resolve('AUTO_OBS_READY');
        };

        rl.question(query, (ans) => {
            if (settled) return;
            settled = true;
            isWaitingForUserPrompt = false;
            onObsAutoReadyCallback = null;
            rl.close();
            resolve(ans.trim());
        });
    });
}

function canFetchExternalAPIs() {
    if (wss.clients.size === 0) return false;
    return forceRunWithoutStream || (obsState.connected && obsState.isStreaming);
}

// ==========================================
// OBS WEBSOCKET YÖNETİCİSİ
// ==========================================
function connectObsWithTimeout(url, password, timeoutMs = OBS_CONNECT_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
        let settled = false;

        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            obs.disconnect().catch(() => {});
            reject(new Error('OBS_CONNECT_TIMEOUT'));
        }, timeoutMs);

        obs.connect(url, password)
            .then((info) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(info);
            })
            .catch((err) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                reject(err);
            });
    });
}

async function syncObsStatus() {
    if (!OBS_STREAM_CHECK || !obsState.connected) return;
    try {
        const [streamStatus, recordStatus, sceneData] = await Promise.all([
            obs.call('GetStreamStatus'),
            obs.call('GetRecordStatus'),
            obs.call('GetCurrentProgramScene')
        ]);

        const wasStreaming = obsState.isStreaming;

        obsState = {
            connected: true,
            authFailed: false,
            isStreaming: streamStatus.outputActive,
            isRecording: recordStatus.outputActive,
            isReconnecting: streamStatus.outputReconnecting,
            currentScene: sceneData.currentProgramSceneName,
            streamTimecode: streamStatus.outputTimecode,
            streamDurationMs: streamStatus.outputDuration,
            skippedFrames: streamStatus.outputSkippedFrames,
            totalFrames: streamStatus.outputTotalFrames,
            lastUpdated: new Date().toISOString()
        };

        broadcastWS('OBS_STATUS', obsState);

        if (obsState.isStreaming && isWaitingForUserPrompt && onObsAutoReadyCallback) {
            onObsAutoReadyCallback();
            return;
        }

        if (!wasStreaming && obsState.isStreaming) {
            if (!isWaitingForUserPrompt) {
                console.log(pc.green(`[OBS] Yayın AKTİF hale geldi! Dinleyiciler devreye alınıyor...`));
            }
            if (!isDonateLoopRunning) fetchAndProcessDonates();
            if (!isValorantLoopRunning) fetchValorantLoop();
        }
    } catch (err) {
        if (!isWaitingForUserPrompt) {
            console.error(pc.red(`[OBS] Veri çekme hatası: ${err.message}`));
        }
    }
}

function startObsPolling() {
    if (!OBS_STREAM_CHECK) return;
    if (obsPollInterval) clearInterval(obsPollInterval);
    obsPollInterval = setInterval(syncObsStatus, 3000);
}

function scheduleObsReconnect() {
    if (!OBS_STREAM_CHECK || obsAuthFailed || obsState.connected) return;
    if (obsReconnectTimeout) clearTimeout(obsReconnectTimeout);
    obsReconnectTimeout = setTimeout(reconnectOBS, 30000);
}

obs.on('ConnectionClosed', () => {
    if (!OBS_STREAM_CHECK) return;
    if (obsState.connected && !isWaitingForUserPrompt) {
        console.log(pc.yellow(`[OBS] Bağlantı koptu! ${obsAuthFailed ? 'Şifre hatalı olduğu için yeniden denenmeyecek.' : '30 saniye sonra yeniden bağlanmaya çalışılacak...'}`));
    }
    obsState.connected = false;
    obsState.isStreaming = false;
    obsState.isRecording = false;
    obsState.lastUpdated = new Date().toISOString();
    broadcastWS('OBS_STATUS', obsState);

    if (obsPollInterval) {
        clearInterval(obsPollInterval);
        obsPollInterval = null;
    }

    scheduleObsReconnect();
});

obs.on('StreamStateChanged', (data) => {
    if (!OBS_STREAM_CHECK) return;
    obsState.isStreaming = data.outputActive;
    obsState.lastUpdated = new Date().toISOString();
    broadcastWS('OBS_STATUS', obsState);

    if (data.outputActive) {
        if (OBS_STREAM_CHECK && forceRunWithoutStream) {
            forceRunWithoutStream = false;
        }

        if (isWaitingForUserPrompt && onObsAutoReadyCallback) {
            onObsAutoReadyCallback();
            return;
        }

        if (!isWaitingForUserPrompt) {
            console.log(pc.green(`[OBS] Yayın BAŞLADI! API dinleyicileri devreye alınıyor...`));
        }
        if (!isDonateLoopRunning) fetchAndProcessDonates();
        if (!isValorantLoopRunning) fetchValorantLoop();
    } else {
        if (!isWaitingForUserPrompt) {
            console.log(pc.yellow(`[OBS] Yayın DURDURULDU!${forceRunWithoutStream ? ' (Zorunlu mod aktif olduğu için dinlemeye devam ediyor)' : ' API istekleri duraklatıldı.'}`));
        }
    }
});

obs.on('CurrentProgramSceneChanged', (data) => {
    if (!OBS_STREAM_CHECK) return;
    obsState.currentScene = data.sceneName;
    obsState.lastUpdated = new Date().toISOString();
    broadcastWS('OBS_STATUS', obsState);
});

async function reconnectOBS() {
    if (!OBS_STREAM_CHECK || obsState.connected || obsAuthFailed) return;

    try {
        await connectObsWithTimeout(OBS_URL, OBS_PASSWORD, OBS_CONNECT_TIMEOUT_MS);
        obsState.connected = true;
        obsState.authFailed = false;

        await syncObsStatus();
        startObsPolling();

        if (obsState.isStreaming && isWaitingForUserPrompt && onObsAutoReadyCallback) {
            onObsAutoReadyCallback();
            return;
        }

        if (!isWaitingForUserPrompt) {
            console.log(pc.green(`[OBS] WebSocket yeniden bağlandı! (${OBS_URL})`));
        }

        if (obsState.isStreaming) {
            if (!isDonateLoopRunning) fetchAndProcessDonates();
            if (!isValorantLoopRunning) fetchValorantLoop();
        }
    } catch (err) {
        obsState.connected = false;
        const msg = err.message || String(err);

        if (msg.toLowerCase().includes('authentication')) {
            obsAuthFailed = true;
            obsState.authFailed = true;
            if (!isWaitingForUserPrompt) {
                console.error(pc.red(`[OBS] HATA: Kimlik doğrulama başarısız (Authentication failed - Şifre yanlış)! Yeniden bağlanma durduruldu.`));
            }
        } else {
            scheduleObsReconnect();
        }
    }
}

// ==========================================
// VALORANT (HENRIKDEV) MMR DÖNGÜSÜ
// ==========================================
async function fetchValorantLoop() {
    if (!HENRIK_API_KEY || !VALO_NAME || !VALO_TAG) {
        console.log(pc.yellow(`[VALO] .env içinde HENRIK_API_KEY, VALO_NAME veya VALO_TAG eksik; Valorant servisi başlatılmadı.`));
        return;
    }

    if (isValorantLoopRunning) return;
    isValorantLoopRunning = true;

    const url = `https://api.henrikdev.xyz/valorant/v2/mmr/${VALO_REGION}/${encodeURIComponent(VALO_NAME)}/${encodeURIComponent(VALO_TAG)}`;

    while (true) {
        if (!canFetchExternalAPIs()) {
            await new Promise(resolve => setTimeout(resolve, 3000));
            continue;
        }

        let nextDelayMs = 30000;

        try {
            const res = await fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': HENRIK_API_KEY,
                    'Accept': 'application/json'
                }
            });

            if (res.status === 429 || res.status >= 500) {
                const retryAfterSec = Number(res.headers.get('retry-after')) || 60;
                nextDelayMs = retryAfterSec * 1000;
                console.warn(pc.yellow(`[VALO] Sunucu / Rate Limit (${res.status}) uyarısı! ${retryAfterSec} saniye bekleniyor...`));
            } else if (res.ok) {
                const payload = await res.json();
                const current = payload.data?.current_data;

                if (current) {
                    const prevRank = valorantState.rankName;
                    const prevKp = valorantState.kp;

                    valorantState = {
                        ready: true,
                        name: payload.data.name || VALO_NAME,
                        tag: payload.data.tag || VALO_TAG,
                        tier: current.currenttier || 0,
                        rankName: current.currenttierpatched || 'Unranked',
                        kp: current.ranking_in_tier ?? 0,
                        lastGameChange: current.mmr_change_to_last_game ?? 0,
                        elo: current.elo ?? 0,
                        icon: current.images?.large || current.images?.small || '',
                        lastUpdated: new Date().toISOString()
                    };

                    if (prevRank !== valorantState.rankName || prevKp !== valorantState.kp) {
                        const sign = valorantState.lastGameChange >= 0 ? '+' : '';
                        console.log(pc.cyan(`[VALO] Rank Güncellendi: ${valorantState.rankName} (${valorantState.kp} KP | Son Maç: ${sign}${valorantState.lastGameChange} KP)`));
                        broadcastWS('VALORANT_UPDATE', valorantState);
                    }
                }
            } else {
                console.error(pc.red(`[VALO] API HTTP Hatası: ${res.status}`));
            }
        } catch (err) {
            console.error(pc.red(`[VALO] Veri çekme hatası: ${err.message}`));
        }

        await new Promise(resolve => setTimeout(resolve, nextDelayMs));
    }
}

// ==========================================
// BYNOGAME BAĞIŞ DÖNGÜSÜ
// ==========================================
async function fetchAndProcessDonates() {
    if (isDonateLoopRunning) return;
    isDonateLoopRunning = true;
    let initial = true;

    async function processDonates(rawDonations, isInitial) {
        if (!Array.isArray(rawDonations)) return;

        let filteredDonations = rawDonations.filter(s => s && typeof s === 'object' && s._id);

        if (IGNORE_TEST_DONATES) {
            filteredDonations = filteredDonations.filter(s =>
                !(s.nickName && s.nickName.toLowerCase() === 'bynogame')
            );
        }

        if (!isInitial) {
            filteredDonations.reverse();
        }

        let barChanged = false;
        let top5Changed = false;

        for (let s of filteredDonations) {
            const rawDonateDate = new Date(s.date);
            const cleanNick = (s.nickName || "Anonim").trim() || "Anonim";
            const amount = Number(s.amount) || 0;

            let donate = {
                id: s._id,
                date: rawDonateDate.toLocaleDateString('tr-TR', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric'
                }),
                nick: cleanNick,
                message: s.message || "",
                amount: amount
            };

            const isTestDonate = cleanNick.toLowerCase() === 'bynogame';
            const canCount = !isTestDonate || COUNT_TEST_DONATES;

            if (canCount && isAfterStartDate(rawDonateDate, barStartDate)) {
                totalDonates += amount;
                barChanged = true;
            }

            if (canCount && isAfterStartDate(rawDonateDate, top5StartDate)) {
                const key = cleanNick.toLocaleLowerCase('tr-TR');
                const existing = donorTotalsMap.get(key);
                if (existing) {
                    existing.totalAmount += amount;
                    existing.count += 1;
                    existing.nick = cleanNick;
                } else {
                    donorTotalsMap.set(key, {
                        nick: cleanNick,
                        totalAmount: amount,
                        count: 1
                    });
                }
                top5Changed = true;
            }

            if (isInitial) {
                donates.push(donate);
            } else {
                donates.unshift(donate);
                pendingDonates.push(donate);
                broadcastWS('DONATE_NEW', donate);
            }
        }

        if (!isInitial && barChanged) {
            broadcastWS('DONATE_BAR_UPDATE', getDonateBarPayload());
        }
        if (!isInitial && top5Changed) {
            broadcastWS('TOP5_UPDATE', {
                title: TOP5_TITLE,
                startDate: top5StartDate ? top5StartDate.toISOString() : null,
                data: getTop5Donors()
            });
        }
    }

    while (true) {
        if (!canFetchExternalAPIs()) {
            await new Promise(resolve => setTimeout(resolve, 3000));
            continue;
        }

        if (initial) {
            let donations = [];
            let i = 0;
            let initialFailed = false;
            while (true) {
                try {
                    i++;
                    const result = await fetchByNoGameJson(`https://api.bynogame.com/streamer/donatelist/${API_KEY}?filters=status:1&sort=date:-1&limit=${LIMIT}&page=${i}`);
                    if (!result.ok) {
                        console.warn(pc.yellow(`[!] ByNoGame İlk Çekim HTTP Hatası (${result.status}) - 30 saniye sonra tekrar denenecek...`));
                        initialFailed = true;
                        break;
                    }
                    const payload = result.data;
                    const pageItems = Array.isArray(payload.data?.data) ? payload.data.data : [];
                    const pageSize = payload.data?.size || pageItems.length;

                    console.log(pc.green(`[+] Sayfa ${i} den ${pageSize} adet donate çekildi`));

                    if (pageItems.length > 0) {
                        donations = donations.concat(pageItems);
                    }
                    if (pageSize < LIMIT || pageItems.length === 0) break;
                } catch (error) {
                    console.error(pc.red(`[!] Hata oluştu: ${error.message}`));
                    initialFailed = true;
                    break;
                }
            }

            if (initialFailed) {
                await new Promise(resolve => setTimeout(resolve, 30000));
                continue;
            }

            await processDonates(donations, true);

            if (donates.length > 0) {
                lastDonateID = donates[0].id;
            } else {
                lastDonateID = "Bulunamadı (0 Bağış)";
            }

            console.log(pc.green(`[+] İlk çekim bitti! Toplam: ${donates.length} adet donate çekildi. (Bar: ${totalDonates} TL | Top 5 Kişi Sayısı: ${getTop5Donors().length})`));
            console.log(pc.yellow(`[!] Son donate ID: ${lastDonateID}`));
            console.log(pc.cyan(`[i] İzleme moduna geçiliyor... (10 saniyede bir kontrol edilecek)`));

            broadcastWS('DONATE_BAR_UPDATE', getDonateBarPayload());
            broadcastWS('TOP5_UPDATE', {
                title: TOP5_TITLE,
                startDate: top5StartDate ? top5StartDate.toISOString() : null,
                data: getTop5Donors()
            });

            initial = false;
        } else {
            await new Promise(resolve => setTimeout(resolve, 10000));

            if (!canFetchExternalAPIs()) continue;

            try {
                const result = await fetchByNoGameJson(`https://api.bynogame.com/streamer/donatelist/${API_KEY}?filters=status:1&sort=date:-1&limit=10&page=1`);
                if (!result.ok) {
                    const backoffMs = (result.status === 429 || result.status >= 500) ? 60000 : 20000;
                    console.warn(pc.yellow(`[!] ByNoGame İzleme HTTP Hatası (${result.status}) - ${backoffMs / 1000} saniye bekleniyor...`));
                    await new Promise(resolve => setTimeout(resolve, backoffMs));
                    continue;
                }

                const payload = result.data;
                let latestDonations = Array.isArray(payload.data?.data) ? payload.data.data : [];

                if (latestDonations.length === 0) continue;

                let newItems = [];
                for (let s of latestDonations) {
                    if (!s || s._id === lastDonateID) break;
                    newItems.push(s);
                }

                if (newItems.length > 0) {
                    await processDonates(newItems, false);
                    lastDonateID = latestDonations[0]._id;
                    console.log(pc.yellow(`[!] YENİ BAĞIŞ GELDİ! ${newItems.length} adet bağış WS ile yayınlandı. (Yeni Bar Toplamı: ${totalDonates} TL)`));
                }
            } catch (error) {
                console.error(pc.red(`[!] İzleme döngüsünde hata: ${error.message}`));
            }
        }
    }
}

// ==========================================
// HERMES DIŞ KÖPRÜ (AYRI PORTTA İZOLE HTTPS SUNUCUSU)
// ==========================================
if (HERMES_ACTIVATE) {
    const hermesApp = express();
    hermesApp.use(express.json());
    hermesApp.use(express.urlencoded({ extended: true }));

    hermesBridge = createHermesBridge({
        broadcastWS,
        getIsPromptBusy: () => isWaitingForUserPrompt || Boolean(activeTerminalApproval)
    });

    hermesApp.use('/api/hermes', hermesBridge.router);

    const hermesServer = https.createServer(tlsOptions, hermesApp);
    hermesServer.listen(HERMES_PORT, () => {
        console.log(pc.magenta(`[HERMES] Durum: AÇIK (Pubkey + E/H Terminal Onaylı) -> https://${HOST}:${HERMES_PORT}/api/hermes`));
    });
} else {
    console.log(pc.yellow(`[HERMES] Durum: KAPALI (HERMES_ACTIVATE=false)`));
}

// ==========================================
// AÇILIŞ KONTROLÜ VE BAŞLATMA
// ==========================================
async function baslat() {
    if (!OBS_STREAM_CHECK) {
        console.log(pc.yellow(`[i] OBS yayın kontrolü devre dışı (OBS_STREAM_CHECK=false). OBS bağlantısı kurulmadan proje doğrudan başlatılıyor...`));
    } else {
        console.log(pc.cyan(`[i] OBS WebSocket kontrol ediliyor (${OBS_URL})...`));

        let obsReadyForStream = false;
        let errorReason = "";
        let retryInfo = "";

        try {
            await connectObsWithTimeout(OBS_URL, OBS_PASSWORD, OBS_CONNECT_TIMEOUT_MS);
            obsState.connected = true;
            obsState.authFailed = false;
            await syncObsStatus();
            startObsPolling();

            if (obsState.isStreaming) {
                obsReadyForStream = true;
                console.log(pc.green(`[+] OBS bağlı ve YAYIN AKTİF! Otomatik başlatılıyor...`));
            } else {
                errorReason = "OBS bağlı ancak şu an YAYIN AKTİF DEĞİL (outputActive: false).";
                retryInfo = "[i] OBS bağlı olduğu sürece 3 saniyede bir yayın durumu kontrol edilecek; bağlantı koparsa 30 saniyede bir yeniden denenecek.";
            }
        } catch (err) {
            obsState.connected = false;
            const msg = err.message || String(err);

            if (msg === 'OBS_CONNECT_TIMEOUT') {
                errorReason = `OBS ile bağlantı kurulamadı (10 saniye zaman aşımı - ${OBS_URL} yanıt vermiyor).`;
                retryInfo = "[i] OBS bağlantısı arka planda 30 saniyede bir yeniden denenecek.";
            } else if (msg.toLowerCase().includes('authentication')) {
                obsAuthFailed = true;
                obsState.authFailed = true;
                errorReason = "OBS WebSocket kimlik doğrulama hatası (Authentication failed - Şifre yanlış).";
                retryInfo = "[i] Şifre hatalı olduğu için OBS'ye otomatik yeniden bağlanma denemesi yapılmayacak.";
            } else if (msg.includes('ECONNREFUSED') || msg.includes('ETIMEDOUT') || msg.includes('EHOSTUNREACH')) {
                errorReason = `OBS ile bağlantı kurulamadı (${OBS_URL} kapalı veya erişilemiyor).`;
                retryInfo = "[i] OBS bağlantısı arka planda 30 saniyede bir yeniden denenecek.";
            } else {
                errorReason = `OBS bağlantı hatası: ${msg}`;
                retryInfo = "[i] OBS bağlantısı arka planda 30 saniyede bir yeniden denenecek.";
            }
        }

        if (!obsReadyForStream) {
            console.log(pc.red(`\n[!] UYARI: ${errorReason}`));
            console.log(pc.cyan(retryInfo));
            console.log(pc.gray(`[i] Dış API'lere (ByNoGame / HenrikDev) gereksiz istek atmamak için otomatik başlatma durduruldu.`));

            if (!obsState.connected && !obsAuthFailed) {
                scheduleObsReconnect();
            }

            const answer = await askOrAutoStart(pc.cyan(`\n[?] OBS ile bağlantı kurulamadı / yayın aktif değil, devam edilsin mi? (E/H): `));

            if (answer === 'AUTO_OBS_READY') {
                console.log(pc.green(`[+] OBS bağlantısı sağlandı ve YAYIN AKTİF! Proje otomatik başlatılıyor...`));
            } else if (answer.toLowerCase() === 'e') {
                forceRunWithoutStream = true;
                console.log(pc.green(`[+] Onay verildi! Dinleyiciler başlatılıyor...`));
            } else {
                console.log(pc.red(`[!] İşlem iptal edildi. Sunucu kapatılıyor...`));
                if (obsReconnectTimeout) clearTimeout(obsReconnectTimeout);
                if (obsPollInterval) clearInterval(obsPollInterval);
                if (obsState.connected) await obs.disconnect();
                process.exit(0);
            }
        }
    }

    server.listen(PORT, () => {
        console.log(pc.green(`[+] Nexus HTTPS & WSS Sunucusu https://${HOST}:${PORT} üzerinde çalışıyor!`));
        console.log(pc.cyan(`[+] Hermes Köprüsü: ${HERMES_ACTIVATE ? pc.green(`AKTİF (Port ${HERMES_PORT} -> /api/hermes)`) : pc.red('KAPALI')}`));
        console.log(pc.cyan(`\n--- TEMİZ OBS BROWSER SOURCE LİNKLERİ (TOKEN GEREKTİRMEZ) ---`));
        console.log(pc.white(`Valorant   : https://${HOST}:${PORT}/valorant`));
        console.log(pc.white(`Donates    : https://${HOST}:${PORT}/donates`));
        console.log(pc.white(`Donate Bar : https://${HOST}:${PORT}/donate-bar`));
        console.log(pc.white(`Top 5      : https://${HOST}:${PORT}/top5`));
        console.log(pc.white(`Rewards    : https://${HOST}:${PORT}/rewards`));
        console.log(pc.white(`Snowfall   : https://${HOST}:${PORT}/snowfall\n`));
    });

    fetchAndProcessDonates();
    fetchValorantLoop();
}

// ==========================================
// API ROTALARI
// ==========================================
app.get('/api/status', requireApiAuth, (req, res) => {
    return res.status(200).json({
        success: true,
        statusCode: 200,
        status: 'online',
        protocol: 'HTTPS + WSS',
        hermesActive: HERMES_ACTIVATE,
        hermesPort: HERMES_PORT,
        snowActive: hermesBridge ? hermesBridge.getSnowState().active : false,
        wsClients: wss.clients.size,
        trustedDevicesCount: Object.keys(trustedDevices).length,
        isStreaming: obsState.isStreaming,
        totalDonates,
        timestamp: new Date().toISOString()
    });
});

app.get('/api/top5', requireApiAuth, (req, res) => {
    return res.status(200).json({
        success: true,
        statusCode: 200,
        title: TOP5_TITLE,
        startDate: top5StartDate ? top5StartDate.toISOString() : null,
        data: getTop5Donors()
    });
});

app.get('/api/donate-bar', requireApiAuth, (req, res) => {
    return res.status(200).json({
        success: true,
        statusCode: 200,
        data: getDonateBarPayload()
    });
});

app.get('/api/valorant', requireApiAuth, (req, res) => {
    return res.status(200).json({
        success: true,
        statusCode: 200,
        data: valorantState
    });
});

app.get('/api/obs', requireApiAuth, (req, res) => {
    return res.status(200).json({
        success: true,
        statusCode: 200,
        streamCheckEnabled: OBS_STREAM_CHECK,
        forceMode: forceRunWithoutStream,
        data: obsState
    });
});

app.get('/api/snow', requireApiAuth, (req, res) => {
    return res.status(200).json({
        success: true,
        statusCode: 200,
        data: hermesBridge ? hermesBridge.getSnowState() : { active: false }
    });
});

app.post('/api/rewards', requireApiAuth, (req, res) => {
    const payload = req.body;
    if (!payload || !payload.id) {
        return res.status(400).json({ success: false, statusCode: 400, error: 'Bad Request: id eksik.' });
    }
    const isAlreadyQueued = pendingRewards.some(item => item.id === payload.id);
    if (isAlreadyQueued || payload.id === lastRewardID) {
        return res.status(409).json({ success: false, statusCode: 409, error: 'Conflict: Ödül zaten işlendi.' });
    }

    const rewardObj = {
        id: payload.id,
        event: payload.event,
        title: payload.title,
        username: payload.username,
        user_id: payload.user_id,
        channel_id: payload.channel_id,
        input: payload.input || 'None',
        color: payload.color || '#00f2fe',
        channel_chat_id: payload.channel_chat_id,
        createdAt: new Date().toISOString()
    };

    pendingRewards.push(rewardObj);
    broadcastWS('REWARD_NEW', rewardObj);

    return res.status(201).json({ success: true, statusCode: 201, id: payload.id });
});

app.get('/api/donates', requireApiAuth, (req, res) => {
    const scope = req.headers['scope'];
    if (scope === 'pending') return res.status(200).json({ success: true, statusCode: 200, data: pendingDonates });
    if (scope === 'full') return res.status(200).json({ success: true, statusCode: 200, data: donates });
    return res.status(400).json({ success: false, statusCode: 400, error: 'Bad Request: Geçersiz scope.' });
});

app.get('/api/rewards', requireApiAuth, (req, res) => {
    return res.status(200).json({ success: true, statusCode: 200, data: pendingRewards });
});

app.delete('/api/donates', requireApiAuth, (req, res) => {
    const scope = req.headers['scope'];
    const id = req.headers['id'];
    if (scope !== 'pending' || !id) return res.status(400).json({ success: false, statusCode: 400, error: 'Bad Request' });

    const initialLength = pendingDonates.length;
    pendingDonates = pendingDonates.filter(item => item.id !== id);
    if (pendingDonates.length < initialLength) {
        broadcastWS('DONATE_ACKED', { id });
        return res.status(200).json({ success: true, statusCode: 200 });
    }
    return res.status(404).json({ success: false, statusCode: 404, error: 'Not Found' });
});

app.delete('/api/rewards', requireApiAuth, (req, res) => {
    const targetId = req.headers['id'];
    if (!targetId) return res.status(400).json({ success: false, statusCode: 400, error: 'Bad Request' });

    const initialLength = pendingRewards.length;
    pendingRewards = pendingRewards.filter(item => item.id !== targetId);
    if (pendingRewards.length === initialLength) return res.status(404).json({ success: false, statusCode: 404, error: 'Not Found' });

    lastRewardID = targetId;
    broadcastWS('REWARD_ACKED', { id: targetId });
    return res.status(200).json({ success: true, statusCode: 200 });
});

// ==========================================
// HTML OVERLAY ROTALARI (TERTEMİZ URL + TERMINAL ONAYLI)
// ==========================================
app.get('/donates', requireOverlayAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'donates.html'));
});

app.get('/rewards', requireOverlayAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'rewards.html'));
});

app.get('/valorant', requireOverlayAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'valorant.html'));
});

app.get('/donate-bar', requireOverlayAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'donate-bar.html'));
});

app.get('/top5', requireOverlayAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'top5.html'));
});

app.get('/snowfall', requireOverlayAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'snowfall.html'));
});

// Başlat
baslat();