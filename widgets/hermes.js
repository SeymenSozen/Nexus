const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const readline = require('readline');
const pc = require('picocolors');

const AUTH_DIR = path.join(__dirname, '..', 'auth');
const HERMES_CLIENTS_PATH = path.join(AUTH_DIR, 'hermes_clients.json');

function ensureAuthDir() {
    if (!fs.existsSync(AUTH_DIR)) {
        fs.mkdirSync(AUTH_DIR, { recursive: true, mode: 0o700 });
    }
}

function loadHermesClients() {
    ensureAuthDir();
    if (!fs.existsSync(HERMES_CLIENTS_PATH)) return {};
    try {
        return JSON.parse(fs.readFileSync(HERMES_CLIENTS_PATH, 'utf8'));
    } catch (err) {
        console.error(pc.red(`[HERMES] hermes_clients.json okuma hatası: ${err.message}`));
        return {};
    }
}

function saveHermesClients(clientsMap) {
    ensureAuthDir();
    fs.writeFileSync(HERMES_CLIENTS_PATH, JSON.stringify(clientsMap, null, 2), { mode: 0o600 });
}

function normalizeIp(rawIp) {
    if (!rawIp) return 'unknown';
    return rawIp.replace(/^::ffff:/, '');
}

function createHermesBridge({ broadcastWS, getIsPromptBusy }) {
    const router = express.Router();
    let approvedKeys = loadHermesClients();

    const pendingApprovals = new Map();
    let isPromptingHermes = false;

    let snowEventState = {
        active: false,
        intensity: 'normal',
        durationSec: 0,
        startedAt: null,
        endsAt: null,
        nextStartAt: null,
        waitMinutes: null,
        nextTimeText: null
    };

    function verifyPubkeySignature(req) {
        const pubkeyB64 = String(req.headers['x-hermes-pubkey'] || '').trim();
        const sigB64 = String(req.headers['x-hermes-signature'] || '').trim();
        const timestamp = String(req.headers['x-hermes-timestamp'] || '').trim();

        if (!pubkeyB64 || !sigB64 || !timestamp) return null;

        const tsNum = Number(timestamp);
        if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 60_000) {
            return null;
        }

        try {
            const pubkeyPem = Buffer.from(pubkeyB64, 'base64').toString('utf8');
            const publicKeyObj = crypto.createPublicKey(pubkeyPem);
            const rawBody = req.body && Object.keys(req.body).length > 0 ? JSON.stringify(req.body) : '';
            const payloadToVerify = `${timestamp}.${req.method.toUpperCase()}.${req.originalUrl}.${rawBody}`;

            const isValid = crypto.verify(
                null,
                Buffer.from(payloadToVerify, 'utf8'),
                publicKeyObj,
                Buffer.from(sigB64, 'base64')
            );

            if (!isValid) return null;

            const fingerprint = crypto.createHash('sha256').update(pubkeyPem).digest('hex');
            return {
                fingerprint,
                shortFp: `SHA256:${fingerprint.slice(0, 16)}`,
                pubkeyPem
            };
        } catch (_) {
            return null;
        }
    }

    function processNextHermesApproval() {
        if (isPromptingHermes) return;
        if (typeof getIsPromptBusy === 'function' && getIsPromptBusy()) {
            setTimeout(processNextHermesApproval, 1000);
            return;
        }

        const nextJob = Array.from(pendingApprovals.values())[0];
        if (!nextJob) return;

        isPromptingHermes = true;
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });

        console.log(pc.bgMagenta(pc.white(`\n [HERMES PUBKEY BAĞLANTI ONAYI] `)));
        console.log(pc.cyan(`  Kaynak Adres : `) + pc.bold(pc.white(`${nextJob.ip}:${nextJob.port}`)));
        console.log(pc.cyan(`  Pubkey İz    : `) + pc.bold(pc.yellow(nextJob.shortFp)));
        console.log(pc.cyan(`  Hedef Rota   : `) + pc.gray(nextJob.route));

        rl.question(pc.yellow(`[?] Bu Public Key'e izin verilsin mi? (E / H): `), (answer) => {
            rl.close();
            const clean = answer.trim().toLowerCase();

            if (clean === 'e') {
                const record = {
                    fingerprint: nextJob.fingerprint,
                    shortFp: nextJob.shortFp,
                    approved: true,
                    ip: nextJob.ip,
                    pubkey: nextJob.pubkeyPem,
                    approvedAt: new Date().toISOString()
                };

                approvedKeys[nextJob.fingerprint] = record;
                saveHermesClients(approvedKeys);

                console.log(pc.green(`[HERMES] ONAYLANDI! ${nextJob.shortFp} (${nextJob.ip}) auth/hermes_clients.json içine kaydedildi.\n`));
                nextJob.resolveAll({ approved: true, record });
            } else {
                console.log(pc.red(`[HERMES] REDDEDİLDİ! ${nextJob.shortFp} (${nextJob.ip}) engellendi (403).\n`));
                nextJob.resolveAll({ approved: false });
            }

            pendingApprovals.delete(nextJob.fingerprint);
            isPromptingHermes = false;
            processNextHermesApproval();
        });
    }

    function waitForKeyApproval(keyInfo, ip, port, route) {
        return new Promise((resolve) => {
            let existing = pendingApprovals.get(keyInfo.fingerprint);
            if (existing) {
                existing.waiters.push(resolve);
                return;
            }

            const waiters = [resolve];
            const job = {
                fingerprint: keyInfo.fingerprint,
                shortFp: keyInfo.shortFp,
                pubkeyPem: keyInfo.pubkeyPem,
                ip,
                port,
                route,
                waiters,
                resolveAll: (res) => waiters.forEach((fn) => fn(res))
            };

            pendingApprovals.set(keyInfo.fingerprint, job);
            processNextHermesApproval();

            setTimeout(() => {
                if (pendingApprovals.has(keyInfo.fingerprint)) {
                    pendingApprovals.delete(keyInfo.fingerprint);
                    job.resolveAll({ approved: false, timeout: true });
                }
            }, 60000);
        });
    }

    async function requireHermesAuth(req, res, next) {
        const clientIp = normalizeIp(req.socket.remoteAddress);
        const remotePort = req.socket.remotePort || 0;

        const keyInfo = verifyPubkeySignature(req);
        if (!keyInfo) {
            return res.status(401).json({
                success: false,
                statusCode: 401,
                error: 'Unauthorized: Geçersiz veya eksik Hermes Pubkey imzası.'
            });
        }

        const existing = approvedKeys[keyInfo.fingerprint];
        if (existing && existing.approved) {
            req.hermesKey = existing;
            return next();
        }

        const approval = await waitForKeyApproval(keyInfo, clientIp, remotePort, req.originalUrl);

        if (approval.approved) {
            req.hermesKey = approval.record;
            return next();
        }

        if (approval.timeout) {
            return res.status(401).json({
                success: false,
                statusCode: 401,
                error: 'Unauthorized: Pubkey onay süresi (60sn) doldu.'
            });
        }

        return res.status(403).json({
            success: false,
            statusCode: 403,
            error: 'Forbidden: Pubkey bağlantısı terminalden reddedildi.'
        });
    }

    router.get('/status', requireHermesAuth, (req, res) => {
        return res.status(200).json({
            success: true,
            statusCode: 200,
            bridge: 'Hermes',
            keyFingerprint: req.hermesKey.shortFp,
            snowEvent: snowEventState,
            timestamp: new Date().toISOString()
        });
    });

    router.all('/snow/schedule', requireHermesAuth, (req, res) => {
        const nextStartAt = Number(req.body?.nextStartAt || req.query.nextStartAt) || null;
        const waitMinutes = Number(req.body?.waitMinutes || req.query.waitMinutes) || null;
        const nextTimeText = String(req.body?.nextTimeText || req.query.nextTimeText || '');

        snowEventState.nextStartAt = nextStartAt;
        snowEventState.waitMinutes = waitMinutes;
        snowEventState.nextTimeText = nextTimeText;

        broadcastWS('SNOW_SCHEDULED', {
            nextStartAt,
            waitMinutes,
            nextTimeText
        });
        console.log(pc.cyan(`[HERMES -> SNOW] Sonraki kar yağışı planlandı: ${waitMinutes} dk sonra (Saat ${nextTimeText}) | Key: ${req.hermesKey.shortFp}`));

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: 'Hermes: Kar yağışı zamanlaması güncellendi.',
            data: snowEventState
        });
    });

    router.all('/snow/start', requireHermesAuth, (req, res) => {
        const duration = Number(req.body?.duration || req.query.duration) || 60;
        const intensity = String(req.body?.intensity || req.query.intensity || 'normal');

        snowEventState = {
            ...snowEventState,
            active: true,
            intensity,
            durationSec: duration,
            startedAt: new Date().toISOString(),
            endsAt: new Date(Date.now() + duration * 1000).toISOString()
        };

        broadcastWS('SNOW_START', snowEventState);
        console.log(pc.cyan(`[HERMES -> SNOW] Kar yağışı başlatıldı! (${duration}sn | Key: ${req.hermesKey.shortFp})`));

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: 'Hermes: Kar yağışı başlatıldı.',
            data: snowEventState
        });
    });

    router.all('/snow/stop', requireHermesAuth, (req, res) => {
        snowEventState.active = false;
        snowEventState.endsAt = new Date().toISOString();

        broadcastWS('SNOW_STOP', snowEventState);
        console.log(pc.yellow(`[HERMES -> SNOW] Kar yağışı durduruldu. (Key: ${req.hermesKey.shortFp})`));

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: 'Hermes: Kar yağışı durduruldu.',
            data: snowEventState
        });
    });

    router.all('/snow/survivor', requireHermesAuth, (req, res) => {
        const username = String(req.body?.username || req.query.username || '').trim();
        if (!username) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                error: 'Bad Request: username parametresi zorunludur.'
            });
        }

        const survivorPayload = {
            username,
            platform: String(req.body?.platform || req.query.platform || 'Discord'),
            multiplier: Number(req.body?.multiplier || req.query.multiplier) || 1.0,
            tickets: Number(req.body?.tickets || req.query.tickets) || 1,
            timestamp: new Date().toISOString()
        };

        broadcastWS('SNOW_SURVIVOR', survivorPayload);
        console.log(pc.green(`[HERMES -> SURVIVOR] ${username} sığınağa ulaştı! (${survivorPayload.multiplier}x)`));

        return res.status(201).json({
            success: true,
            statusCode: 201,
            data: survivorPayload
        });
    });

    return {
        router,
        getSnowState: () => snowEventState
    };
}

module.exports = { createHermesBridge };
