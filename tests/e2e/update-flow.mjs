// Roketatar — tarayıcı e2e: gerçek Chromium, unpacked yükleme, dört senaryo.
//
// Çalıştırma: node tests/e2e/update-flow.mjs   (başsız)
// Gereksinim: playwright CPU (npm i -D playwright && npx playwright install chromium)
//
// Her senaryo taze bir profil + geçici bir kopya eklenti kullanır:
//   - temp kopyada pinli SPKI, testin ürettiği geçici Ed25519 anahtarına çevrilir
//   - otomatik güncelleme URL'i ölü porta çevrilir (başlangıç yarışı olmasın)
//   - yerel HTTP sunucusu imza zincirini (crx.sha256.sig → CRX → build_manifest) yayar
//   - sw üzerinden rkCheckSelfUpdate çağrılır, RK_LAST_STATUS ve storage okunur
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EXT_SRC = path.join(ROOT, 'Roketatar Tema');
const CRX_NAME = 'roketatar-tema.crx';

// Sürümler manifest'ten türetilir; elle yazılan sürüm bump'ta kırılıyor.
const LOCAL_VERSION = JSON.parse(fs.readFileSync(path.join(EXT_SRC, 'manifest.json'), 'utf8')).version;
const [V_MAJOR, V_MINOR, V_PATCH] = LOCAL_VERSION.split('.').map(Number);
const HIGHER_VERSION = `${V_MAJOR + 1}.0.0`;
const LOWER_VERSION = V_PATCH > 0 ? `${V_MAJOR}.${V_MINOR}.${V_PATCH - 1}` : V_MINOR > 0 ? `${V_MAJOR}.${V_MINOR - 1}.0` : `${V_MAJOR - 1}.0.0`;

function ed25519Pair() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const raw = publicKey.export({ type: 'spki', format: 'der' });
    const spki = raw.toString('base64');
    return { spki, privateKey };
}

function signB64(priv, buf) {
    return crypto.sign(null, buf, priv).toString('base64');
}

const sha256hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function makeTempExt(pair) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-e2e-ext-'));
    fs.cpSync(EXT_SRC, dir, { recursive: true });
    // pinli SPKI → test anahtarı
    const suPath = path.join(dir, 'self-update.js');
    let su = fs.readFileSync(suPath, 'utf8');
    su = su.replace(/(const RK_UPDATE_PUBKEY_SPKI\s*=\s*')([^']+)(')/, `$1${pair.spki}$3`);
    fs.writeFileSync(suPath, su);
    // otomatik başlangıç güncellemesini ölü porta yönlendir (testin kendi çağrısı çalışsın)
    const bgPath = path.join(dir, 'background.js');
    let bg = fs.readFileSync(bgPath, 'utf8');
    bg = bg.replace(/rkInitSelfUpdate\('[^']*'/, "rkInitSelfUpdate('http://127.0.0.1:9/manifest.json'");
    fs.writeFileSync(bgPath, bg);
    // test sunucusuna izin (host_permissions olmadan SW fetch'i sessiz null döner)
    const mfPath = path.join(dir, 'manifest.json');
    const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
    mf.host_permissions = [...(mf.host_permissions || []), 'http://127.0.0.1/*'];
    fs.writeFileSync(mfPath, JSON.stringify(mf, null, 2));
    return dir;
}

function makePayload(priv, version) {
    // Yayınlanan set: manifest.json + crx + crx.sha256(+sig) + build_manifest(+sig) + dosyalar
    const manifest = Buffer.from(JSON.stringify({ manifest_version: 3, name: 'Roketatar Tema test', version }) + '\n');
    const dataFile = Buffer.from('test-file-content\n');
    const crx = Buffer.from('RK-E2E-CRX-BYTES-' + version + '\n');
    const crxSha = Buffer.from(sha256hex(crx) + '\n');
    const files = {
        'manifest.json': sha256hex(manifest),
        'data.txt': sha256hex(dataFile)
    };
    const bm = Buffer.from(JSON.stringify({ alg: 'sha256', files, version }));
    return {
        'manifest.json': manifest,
        'data.txt': dataFile,
        [CRX_NAME]: crx,
        'crx.sha256': crxSha,
        'crx.sha256.sig': Buffer.from(signB64(priv, crxSha)),
        'build_manifest.json': bm,
        'build_manifest.json.sig': Buffer.from(signB64(priv, bm))
    };
}

function serve(payload) {
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://x');
        const name = decodeURIComponent(url.pathname.replace(/^\//, ''));
        const body = payload[name];
        if (!body) {
            res.writeHead(404);
            res.end('not found');
            return;
        }
        res.writeHead(200, { 'content-type': 'application/octet-stream' });
        res.end(body);
    });
    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            resolve({ server, port: server.address().port });
        });
    });
}

async function openExtension(extDir) {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-e2e-profile-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
        headless: true,
        channel: 'chromium',
        args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`]
    });
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 20000 });
    // başlangıçtaki ölü-port denemesi otursun
    await new Promise((r) => setTimeout(r, 800));
    return { context, sw, userDataDir };
}

async function scenario(name, { version, corruptSig, deadNetwork }) {
    const pair = ed25519Pair();
    const extDir = makeTempExt(pair);
    const payload = makePayload(pair.privateKey, version);
    if (corruptSig) {
        // imza bozulur: geçerli base64 ama yanlış baytlar
        payload['crx.sha256.sig'] = Buffer.from(Buffer.alloc(64, 7).toString('base64'));
    }
    let server = null;
    let port = 9;
    if (!deadNetwork) {
        const s = await serve(payload);
        server = s.server;
        port = s.port;
    }
    const { context, sw, userDataDir } = await openExtension(extDir);
    try {
        const baseUrl = `http://127.0.0.1:${port}/`;
        const status = await sw.evaluate(
            async ([manifestUrl, crxName]) => {
                await rkCheckSelfUpdate(manifestUrl, crxName);
                return rkGetLastStatus();
            },
            [baseUrl + 'manifest.json', CRX_NAME]
        );
        const stored = await sw.evaluate(() => chrome.storage.local.get(null));
        const localVersion = await sw.evaluate(() => chrome.runtime.getManifest().version);
        return { status, stored, localVersion };
    } finally {
        await context.close();
        if (server) server.close();
        fs.rmSync(userDataDir, { recursive: true, force: true });
        fs.rmSync(extDir, { recursive: true, force: true });
    }
}

const results = [];
function report(name, ok, detail) {
    results.push({ name, ok, detail });
    console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + detail);
}

try {
    // 1) Sağlıklı güncelleme: imza zinciri geçer, sürüm yükselir → APPLIED_NEEDS_RELOAD
    {
        const r = await scenario('healthy', { version: HIGHER_VERSION });
        const ok = r.status === 'APPLIED_NEEDS_RELOAD' && !!r.stored.rk_update_verified && r.stored.rk_update_verified.version === HIGHER_VERSION;
        report('sağlıklı güncelleme', ok, `status=${r.status}, verified=${r.stored.rk_update_verified && r.stored.rk_update_verified.version}`);
    }
    // 2) Bozuk imza: reddedilir, mevcut sürüm ayakta kalır
    {
        const r = await scenario('bad-sig', { version: HIGHER_VERSION, corruptSig: true });
        const ok = r.status === 'REJECTED' && !r.stored.rk_update_verified && r.localVersion === LOCAL_VERSION;
        report('bozuk imza reddi', ok, `status=${r.status}, verified=${!!r.stored.rk_update_verified}, local=${r.localVersion}`);
    }
    // 3) Downgrade: düşük sürüm kilitlenir, verified yazılmaz
    {
        const r = await scenario('downgrade', { version: LOWER_VERSION });
        const ok = r.status === 'guncel' && !r.stored.rk_update_verified;
        report('downgrade kilidi', ok, `status=${r.status}, verified=${!!r.stored.rk_update_verified}`);
    }
    // 4) Ağ kesintisi: fail-closed, yarım kurulum yok (verified yazılmaz)
    {
        const r = await scenario('network-fail', { version: HIGHER_VERSION, deadNetwork: true });
        const ok = r.status === 'REJECTED' && !r.stored.rk_update_verified;
        report('ağ kesintisi fail-closed', ok, `status=${r.status}, verified=${!!r.stored.rk_update_verified}`);
    }
} catch (err) {
    console.error('E2E hata:', err);
    process.exitCode = 1;
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nE2E: ${results.length - failed}/${results.length} geçti`);
if (failed) process.exitCode = 1;
