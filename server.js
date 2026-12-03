const express = require('express');
const cors = require('cors');
const pc = require('picocolors');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { OBSWebSocket } = require('obs-websocket-js');

require('dotenv').config({ quiet: true });

const app = express();  
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/static', express.static(path.join(__dirname, 'static')));

const HOST = process.env.HOST || os.hostname();
const PORT = process.env.PORT || 5000;
const API_KEY = process.env.API_KEY || 'none';
const LIMIT = Number(process.env.LIMIT) || 100;
const IGNORE_TEST_DONATES = process.env.IGNORE_TEST_DONATES === 'true';
const COUNT_TEST_DONATES = process.env.COUNT_TEST_DONATES === 'true';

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

// Valorant (HenrikDev) Ayarları
const HENRIK_API_KEY = process.env.HENRIK_API_KEY || '';
const VALO_REGION = process.env.VALO_REGION || 'eu';
const VALO_NAME = process.env.VALO_NAME || '';
const VALO_TAG = process.env.VALO_TAG || '';

if (!API_KEY || API_KEY === 'none') {
    console.error(pc.red("[!] Api key tanımlanmamış! sunucu başlatılamıyor..."));
    process.exit(1);
}

// Türkçe ("30 Kasım 2026"), noktalı ("30.11.2026") ve ISO ("2026-11-30") tarihleri çözen yardımcı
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

// Donate Bar Başlangıç Tarihi (Günümüze kadar)
const barStartDate = parseFlexibleDate(DONATE_BAR_START_DATE);
if (barStartDate) barStartDate.setHours(0, 0, 0, 0);

// Top 5 Başlangıç Tarihi (Günümüze kadar)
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

// Durum Değişkenleri
let lastDonateID = "";
let lastRewardID = "";
let donates = [];
let pendingDonates = [];
let pendingRewards = [];
let totalDonates = 0;

// Top 5 için bağışçı toplamları haritası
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

// Valorant Anlık Durum Objesi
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

// Kontrol Bayrakları
let forceRunWithoutStream = !OBS_STREAM_CHECK;
let isDonateLoopRunning = false;
let isValorantLoopRunning = false;
let obsAuthFailed = false;
let isWaitingForUserPrompt = false;
let onObsAutoReadyCallback = null;

// OBS Anlık Durum Objesi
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
    return forceRunWithoutStream || (obsState.connected && obsState.isStreaming);
}

// ==========================================
// OBS WEBSOCKET YÖNETİCİSİ
// ==========================================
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

    if (data.outputActive) {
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
});

async function reconnectOBS() {
    if (!OBS_STREAM_CHECK || obsState.connected || obsAuthFailed) return;

    try {
        await obs.connect(OBS_URL, OBS_PASSWORD);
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
// VALORANT (HENRIKDEV) MMR DÖNGÜSÜ (30 SN + RATE LIMIT KORUMASI)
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

        let nextDelayMs = 30000; // Standart 30 saniyede bir güncelleme

        try {
            const res = await fetch(url, {
                method: 'GET',
                headers: {
                    'Authorization': HENRIK_API_KEY,
                    'Accept': 'application/json'
                }
            });

            if (res.status === 429) {
                // Rate limit aşılırsa API'nin belirttiği süreyi (veya varsayılan 60 sn) bekle
                const retryAfterSec = Number(res.headers.get('retry-after')) || 60;
                nextDelayMs = retryAfterSec * 1000;
                console.warn(pc.yellow(`[VALO] Rate Limit (429) uyarısı! ${retryAfterSec} saniye bekleniyor...`));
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

            // 1. Donate Bar Başlangıç Tarihi Kontrolü (Günümüze kadar)
            if (canCount && isAfterStartDate(rawDonateDate, barStartDate)) {
                totalDonates += amount;
            }

            // 2. Top 5 Bağışçı Başlangıç Tarihi Kontrolü (Günümüze kadar)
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
            }

            if (isInitial) {
                donates.push(donate);
            } else {
                donates.unshift(donate);
                pendingDonates.push(donate);
            }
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
            while (true) {
                try {
                    i++;
                    let res = await fetch(`https://api.bynogame.com/streamer/donatelist/${API_KEY}?filters=status:1&sort=date:-1&limit=${LIMIT}&page=${i}`, {
                        method: 'GET',
                        headers: fetchHeaders
                    });
                    if (!res.ok) {
                        const errText = await res.text();
                        console.error(pc.red(`[!] Sunucu Yanıtı: ${errText.slice(0, 300)}`));
                        throw new Error(`HTTP Hatası; Kod: ${res.status}`);
                    }
                    let payload = await res.json();
                    const pageItems = Array.isArray(payload.data?.data) ? payload.data.data : [];
                    const pageSize = payload.data?.size || pageItems.length;

                    console.log(pc.green(`[+] Sayfa ${i} den ${pageSize} adet donate çekildi`));

                    if (pageItems.length > 0) {
                        donations = donations.concat(pageItems);
                    }
                    if (pageSize < LIMIT || pageItems.length === 0) break; 
                } catch (error) {
                    console.error(pc.red(`[!] Hata oluştu: ${error.message}`));
                    break;
                }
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
            
            initial = false;
        } else {
            await new Promise(resolve => setTimeout(resolve, 10000));

            if (!canFetchExternalAPIs()) continue;

            try {
                let res = await fetch(`https://api.bynogame.com/streamer/donatelist/${API_KEY}?filters=status:1&sort=date:-1&limit=10&page=1`, {
                    method: 'GET',
                    headers: fetchHeaders
                });
                if (!res.ok) {
                    const errText = await res.text();
                    console.error(pc.red(`[!] İzleme HTTP Hatası (${res.status}): ${errText.slice(0, 300)}`));
                    continue;
                }

                let payload = await res.json();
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
                    console.log(pc.yellow(`[!] YENİ BAĞIŞ GELDİ! ${newItems.length} adet bağış pending listesine eklendi. (Yeni Bar Toplamı: ${totalDonates} TL)`));
                }
            } catch (error) {
                console.error(pc.red(`[!] İzleme döngüsünde hata: ${error.message}`));
            }
        }
    }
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
            await obs.connect(OBS_URL, OBS_PASSWORD);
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

            if (msg.toLowerCase().includes('authentication')) {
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
            console.log(pc.gray(`[i] Bu kontrolü kapatmak istersen .env dosyasından OBS_STREAM_CHECK=false yapabilirsin.`));

            if (!obsState.connected && !obsAuthFailed) {
                scheduleObsReconnect();
            }

            const answer = await askOrAutoStart(pc.cyan(`\n[?] Projeyi yine de çalıştırmak ister misin? (E/H): `));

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

    if (barStartDate) {
        console.log(pc.cyan(`[i] Donate Bar başlangıç tarihi: ${barStartDate.toLocaleDateString('tr-TR')} - Günümüz`));
    }
    if (top5StartDate) {
        console.log(pc.cyan(`[i] Top 5 Bağışçı başlangıç tarihi: ${top5StartDate.toLocaleDateString('tr-TR')} - Günümüz`));
    }
    if (IGNORE_TEST_DONATES) {
        console.log(pc.cyan(`[i] ByNoGame test bağışlarını yoksayma (ignore) aktif.`));
    }
    if (COUNT_TEST_DONATES) {
        console.log(pc.yellow(`[i] Test bağışları (ByNoGame) toplam hesaplamalara DAHİL EDİLİYOR (COUNT_TEST_DONATES=true).`));
    }
    console.log(pc.green(`[+] API Key: ${API_KEY}`));

    app.listen(PORT, () => {
        console.log(pc.green(`[+] Nexus Widget ${HOST}:${PORT} üzerinde çalışıyor!`));
    });

    fetchAndProcessDonates();
    fetchValorantLoop();
}

// ==========================================
// API ROTALARI
// ==========================================
app.get('/api/top5', (req, res) => {
    return res.status(200).json({
        success: true,
        title: TOP5_TITLE,
        startDate: top5StartDate ? top5StartDate.toISOString() : null,
        data: getTop5Donors()
    });
});

app.get('/api/donate-bar', (req, res) => {
    const percentage = DONATE_BAR_TARGET_AMOUNT > 0 
        ? Math.min(100, Number(((totalDonates / DONATE_BAR_TARGET_AMOUNT) * 100).toFixed(2)))
        : 0;

    return res.status(200).json({
        success: true,
        data: {
            currentAmount: totalDonates,
            targetAmount: DONATE_BAR_TARGET_AMOUNT,
            targetText: DONATE_BAR_TARGET_TEXT,
            color: DONATE_BAR_COLOR,
            animation: DONATE_BAR_ANIMATION,
            percentage: percentage,
            startDate: barStartDate ? barStartDate.toISOString() : null,
            countTestDonates: COUNT_TEST_DONATES
        }
    });
});

app.get('/api/valorant', (req, res) => {
    return res.status(200).json({
        success: true,
        data: valorantState
    });
});

app.get('/api/obs', (req, res) => {
    return res.status(200).json({
        success: true,
        streamCheckEnabled: OBS_STREAM_CHECK,
        forceMode: forceRunWithoutStream,
        data: obsState
    });
});

app.post('/api/rewards', (req, res) => {
    const payload = req.body;
    
    if (!payload || !payload.id) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            error: 'Veri belirtilmedi veya id geçersiz'
        });
    }

    const isAlreadyQueued = pendingRewards.some(item => item.id === payload.id);
    if (isAlreadyQueued || payload.id === lastRewardID) {
        return res.status(409).json({
            success: false,
            error: 'Bu ödül zaten kuyrukta veya işlendi.'
        });
    }

    pendingRewards.push({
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
    });
    console.log(`[KICK REWARD] ${payload.username} -> "${payload.title}" kullandı. (ID: ${payload.id})`);
    return res.status(201).json({
        success: true,
        message: 'Ödül başarıyla kuyruğa eklendi',
        id: payload.id,
        queue_size: pendingRewards.length
    });
});

app.get('/api/status', (req, res) => {
    res.json({
        status: 'online',
        message: 'Nexus Widget API aktif ve çalışıyor!',
        streamCheckEnabled: OBS_STREAM_CHECK,
        obsConnected: obsState.connected,
        obsAuthFailed: obsState.authFailed,
        isStreaming: obsState.isStreaming,
        forceMode: forceRunWithoutStream,
        valorantReady: valorantState.ready,
        totalDonates: totalDonates,
        timestamp: new Date()
    });
});

app.get('/api/donates', (req, res) => {
    const scope = req.headers['scope'];
    if (!scope) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            error: 'Scope belirtilmedi'
        });
    }
    else if (scope == 'pending') {
        return res.status(200).json({
            success: true,
            statusCode: 200,
            scope: 'pending',
            count: pendingDonates.length,
            data: pendingDonates
        });
    }
    else if (scope === 'full') {
        return res.status(200).json({
            success: true,
            statusCode: 200,
            scope: 'full',
            count: donates.length,
            data: donates
        });
    }
    else {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            error: 'Geçersiz scope'
        });
    }
});

app.get('/api/rewards', (req, res) => {
    return res.status(200).json({
        success: true,
        data: pendingRewards
    });
});

app.delete('/api/donates', (req, res) => {
    const scope = req.headers['scope'];
    const id = req.headers['id'];
    if (!scope) {
        return res.status(400).json({
            success: false,
            error: 'Scope belirtilmedi',
            statusCode: 400
        });
    }
    else if (scope == 'pending') {
        if (!id) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                error: 'Id belirtilmedi'
            });
        }
        const initialLenght = pendingDonates.length;
        pendingDonates = pendingDonates.filter(item => item.id !== id);
        if (pendingDonates.length < initialLenght) {
            return res.status(200).json({
                success: true,
                statusCode: 200,
                scope: 'pending',
                message: `ID: ${id} pending listesinden silindi`
            });
        } else {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                scope: 'pending',
                error: `ID: ${id} pending listesinde bulunamadı`
            });
        }
    }
    else {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            error: 'Geçersiz scope'
        });
    }
});

app.delete('/api/rewards', (req, res) => {
    const targetId = req.headers['id'];

    if (!targetId) {
        return res.status(400).json({
            success: false,
            message: 'Silinecek reward id başlığı eksik.'
        });
    }

    pendingRewards = pendingRewards.filter(item => item.id !== targetId);
    lastRewardID = targetId;

    return res.json({
        success: true,
        message: `Ödül (${targetId}) silindi.`,
        last_id: lastRewardID
    });
});

// Html Rotaları
app.get('/donates', (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'donates.html'));
});

app.get('/rewards', (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'rewards.html'));
});

app.get('/valorant', (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'valorant.html'));
});

app.get('/donate-bar', (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'donate-bar.html'));
});

app.get('/top5', (req, res) => {
    res.sendFile(path.join(__dirname, 'templates', 'top5.html'));
});

// Başlat
baslat();