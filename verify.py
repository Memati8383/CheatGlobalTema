#!/usr/bin/env python3
"""Roketatar statik doğrulama: manifest, imza zinciri, sürüm paritesi, sözdizimi, referanslar."""
import base64
import hashlib
import io
import json
import os
import re
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET

from crxlib import (
    PACK_EXCLUDE_NAMES, PACK_EXCLUDE_SUFFIXES, is_pack_excluded,
    sha256_file, sig_bytes_from_file, ed25519_verify,
    crx_zip_offset, crx_manifest_version, crx_entries,
    DRIFT_GROUPS, drift_problems, SHADOW_INJECTED_CSS,
)

ROOT = os.path.dirname(os.path.abspath(__file__))
STRICT = "--strict" in sys.argv
SIG_ONLY = "--sig-only" in sys.argv

EXTS = {
    'Roketatar Tema': {'id': 'hlhpfimdjkiddcaadmbgilgffhmiknbd', 'xml': 'update_tema.xml',
                        'crx': 'roketatar-tema.crx'},
    'Roketatar Discord': {'id': 'moeneamgflnaagolagcfigpcjalmfaii', 'xml': 'update_discord.xml',
                          'crx': 'roketatar-discord.crx'},
}

errors = []
warnings = []

PACK_EXCLUDE_NAMES = {'build_manifest.json', 'crx.sha256'}
PACK_EXCLUDE_SUFFIXES = ('.sig', '.crx')


def ok(msg):
    print(f'  [OK] {msg}')


def fail(msg):
    errors.append(msg)
    print(f'  [FAIL] {msg}')


def warn(msg):
    warnings.append(msg)
    print(f'  [WARN] {msg}')


def is_pack_excluded(rel):
    rel = rel.replace('\\', '/')
    # Chrome, unpacked eklentiyi yuklerken ext dizinine _metadata/ uretir; CRX'e girmez.
    if rel.startswith('_metadata/'):
        return True
    name = rel.rsplit('/', 1)[-1]
    if name in PACK_EXCLUDE_NAMES:
        return True
    return name.endswith(PACK_EXCLUDE_SUFFIXES)


def disk_file_hashes(ext_dir):
    """Paket dosyalarının disk hash'leri (build_update.collect_package_files ile aynı kurallar)."""
    out = {}
    for base, _dirs, files in os.walk(ext_dir):
        for fn in files:
            full = os.path.join(base, fn)
            rel = os.path.relpath(full, ext_dir).replace(os.sep, '/')
            if is_pack_excluded(rel):
                continue
            h = hashlib.sha256()
            with open(full, 'rb') as f:
                for chunk in iter(lambda: f.read(1 << 20), b''):
                    h.update(chunk)
            out[rel] = h.hexdigest()
    return out




# ---------------------------------------------------------------- imza yardımcıları

def load_pubkey():
    """keys/update_signing.pub — 32 bayt ham Ed25519 public key, pinli."""
    pub_path = os.path.join(ROOT, 'keys', 'update_signing.pub')
    if not os.path.isfile(pub_path):
        raise SystemExit(f'Pinli public anahtar yok: {pub_path}')
    with open(pub_path, 'rb') as f:
        raw = f.read()
    if len(raw) != 32:
        raise SystemExit(f'keys/update_signing.pub 32 bayt değil ({len(raw)} bayt)')
    return raw




def verify_signature(pubkey_raw, raw_bytes, sig_path, label):
    """Ham bayt üzerinden Ed25519 doğrulaması. Eksik .sig her modda hatadır."""
    if not os.path.isfile(sig_path):
        fail(f'{label}: {os.path.basename(sig_path)} yok')
        return False
    sig = sig_bytes_from_file(sig_path)
    if sig is None:
        fail(f'{label}: {os.path.basename(sig_path)} biçimi geçersiz (64 bayt ya da base64 değil)')
        return False
    if not ed25519_verify(pubkey_raw, raw_bytes, sig):
        fail(f'{label}: İMZA GEÇERSİZ -> {os.path.basename(sig_path)}')
        return False
    return True


def parse_json_strict(raw_bytes, label):
    """İmza doğrulamasından SONRA: yinelenen anahtar ve kuyruk çöpü tespiti."""
    def hook(pairs):
        seen = {}
        for k, v in pairs:
            if k in seen:
                raise ValueError(f'yinelenen anahtar: {k!r}')
            seen[k] = v
        return seen

    text = raw_bytes.decode('utf-8')
    try:
        obj, end = json.JSONDecoder(object_pairs_hook=hook).raw_decode(text)
    except ValueError as e:
        fail(f'{label}: JSON ayrıştırılamadı/kuyruk çöpü ({e})')
        return None
    tail = text[end:].strip()
    if tail:
        fail(f'{label}: JSON sonunda kuyruk çöpü var')
        return None
    return obj


# ---------------------------------------------------------------- sabit çözümleme

def sibling_dir():
    if '--sibling' in sys.argv:
        i = sys.argv.index('--sibling')
        if i + 1 < len(sys.argv):
            return os.path.abspath(sys.argv[i + 1])
    env = os.environ.get('SIBLING_REPO')
    if env:
        return os.path.abspath(env)
    return os.path.join(os.path.dirname(ROOT), 'CheatGlobalTema')


SIBLING = sibling_dir()
PUBKEY = load_pubkey()


# 0. Pinli public key senkronu (G3): build_update.py ve self-update.js SPKI sabitleri
# keys/update_signing.pub ile ayni anahtari tasimali. Uc kopya, tek dogrulama.
def _spki_tail_bytes(spki_b64):
    try:
        der = base64.b64decode(spki_b64.strip(), validate=True)
    except Exception:
        return None
    if len(der) < 32:
        return None
    return der[-32:]


def _check_pinned_pubkeys():
    """G3b: sabitler tek kaynaktan (keys/update_signing.pub) gelen GENERATED bloklardir.

    scripts/gen_pubkey_const.py ayni uretimi yapar; burada yeniden uretilip commit'li
    sabitlerle karsilastirilir. Tek bayt fark -> fail-closed.
    """
    import importlib.util
    gen_path = os.path.join(ROOT, 'scripts', 'gen_pubkey_const.py')
    if not os.path.isfile(gen_path):
        fail('SPKI senkronu: scripts/gen_pubkey_const.py yok')
        return
    spec = importlib.util.spec_from_file_location('rk_gen_pubkey_const', gen_path)
    gen = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen)
    expected_value = gen.spki_b64(PUBKEY)
    tlist = gen.targets()
    for idx, (label, path) in enumerate([
        ('build_update.py', os.path.join(ROOT, 'build_update.py')),
        ('self-update.js', os.path.join(ROOT, 'Roketatar Tema', 'self-update.js')),
    ]):
        _, pat, block_fn = tlist[idx]
        if not os.path.isfile(path):
            fail(f'SPKI senkronu: {label} yok')
            continue
        with open(path, encoding='utf-8') as f:
            src = f.read()
        if gen.MARKER not in src:
            fail(f'SPKI senkronu: {label} GENERATED isareti yok')
            continue
        m = re.search(pat, src)
        if not m:
            fail(f'SPKI senkronu: {label} içinde sabit bulunamadı')
            continue
        tail = _spki_tail_bytes(expected_value)
        if tail != PUBKEY:
            fail('SPKI senkronu: üretilen SPKI keys/update_signing.pub ile eşleşmiyor')
            continue
        rendered, n = gen.render_expected(src, pat, block_fn, expected_value)
        if n != 1 or rendered != src:
            fail(f'SPKI senkronu: {label} sabiti gen_pubkey_const üretimiyle farklı (regenerate et)')
        else:
            ok(f'SPKI senkronu: {label} -> update_signing.pub (GENERATED)')


_check_pinned_pubkeys()

# 1. Manifestler + imzalar
for name, meta in EXTS.items():
    mpath = os.path.join(ROOT, name, 'manifest.json')
    if not os.path.isfile(mpath):
        fail(f'{name}: manifest.json yok')
        continue
    with open(mpath, 'rb') as f:
        raw_manifest = f.read()
    verify_signature(PUBKEY, raw_manifest, mpath + '.sig', f'{name}/manifest.json')
    man = parse_json_strict(raw_manifest, f'{name}/manifest.json')
    if man is None:
        continue

    if man.get('manifest_version') != 3:
        fail(f'{name}: manifest_version 3 değil')
    if not re.fullmatch(r'\d+\.\d+\.\d+', str(man.get('version', ''))):
        fail(f'{name}: sürüm biçimi geçersiz ({man.get("version")})')
    # content_scripts dosyaları mevcut mu
    for cs in man.get('content_scripts', []):
        for rel in list(cs.get('css', [])) + list(cs.get('js', [])):
            if not os.path.isfile(os.path.join(ROOT, name, rel)):
                fail(f'{name}: content_scripts dosyası yok -> {rel}')
    if man.get('background', {}).get('service_worker'):
        sw = man['background']['service_worker']
        if not os.path.isfile(os.path.join(ROOT, name, sw)):
            fail(f'{name}: service_worker yok -> {sw}')
    # update xml sürümü — kardeş repo (CheatGlobalTema) içinde de ara
    xml_path = os.path.join(ROOT, meta['xml'])
    if not os.path.isfile(xml_path):
        sibling = os.path.join(SIBLING, meta['xml'])
        if os.path.isfile(sibling):
            xml_path = sibling
    if os.path.isfile(xml_path):
        tree = ET.parse(xml_path)
        ns = {'g': 'http://www.google.com/update2/response'}
        app = tree.find('.//g:app', ns)
        ver = app.find('.//g:updatecheck', ns).get('version') if app is not None else None
        if SIG_ONLY:
            ok(f'{name}: xml sürüm paritesi atlandı (--sig-only)')
        elif ver != man.get('version'):
            fail(f'{name}: manifest {man.get("version")} != {meta["xml"]} {ver}')
        else:
            ok(f'{name}: manifest + xml sürüm eşleşiyor ({ver})')
    else:
        warn(f'{name}: {meta["xml"]} bulunamadı')
    ok(f'{name}: manifest geçerli, MV3, sürüm {man.get("version")}')

# 1b. build_manifest.json + imzası + yükün tamamı
for name, meta in EXTS.items():
    bpath = os.path.join(ROOT, name, 'build_manifest.json')
    if not os.path.isfile(bpath):
        fail(f'{name}: build_manifest.json yok')
        continue
    with open(bpath, 'rb') as f:
        braw = f.read()
    if not verify_signature(PUBKEY, braw, bpath + '.sig', f'{name}/build_manifest.json'):
        continue
    bm = parse_json_strict(braw, f'{name}/build_manifest.json')
    if bm is None:
        continue
    files = bm.get('files')
    if not isinstance(files, dict):
        fail(f'{name}: build_manifest.json files alanı yok')
        continue

    # self-referans
    if 'build_manifest.json' in files:
        raise SystemExit(f'self-referans: {name} build_manifest.json kendi listesinde')
    # özellikle self-update.js ve SW entry kapsanmalı
    with open(os.path.join(ROOT, name, 'manifest.json'), encoding='utf-8') as f:
        man_v = json.load(f)
    sw = (man_v.get('background') or {}).get('service_worker')
    for must in ('self-update.js', sw):
        if must and must not in files:
            raise SystemExit(f'{name}: build_manifest.json {must} dosyasını içermiyor')
    # disk hash'leri ile karşılaştır (self-update.js'e eklenen bayt yakalanır)
    disk = disk_file_hashes(os.path.join(ROOT, name))
    for rel in sorted(set(disk) | set(files)):
        if rel not in files:
            fail(f'{name}: {rel} build_manifest.json listesinde yok')
        elif rel not in disk:
            fail(f'{name}: {rel} diskte yok')
        elif disk[rel] != files[rel]:
            fail(f'{name}: {rel} hash uyuşmuyor (build_manifest güncel değil)')
    if not SIG_ONLY:
        if bm.get('version') != man_v.get('version'):
            fail(f'{name}: build_manifest sürümü {bm.get("version")} != manifest {man_v.get("version")}')
    ok(f'{name}: build_manifest.json imzası + kapsam geçerli ({len(files)} dosya)')

# 1c. CRX: sürüm paritesi + crx.sha256 + girdi hash'leri
for name, meta in EXTS.items():
    mpath = os.path.join(ROOT, name, 'manifest.json')
    if not os.path.isfile(mpath):
        continue
    with open(mpath, encoding='utf-8') as f:
        man_v = json.load(f).get('version')

    sha_path = os.path.join(ROOT, name, 'crx.sha256')
    want_sha = None
    if not os.path.isfile(sha_path):
        fail(f'{name}: crx.sha256 yok')
    else:
        with open(sha_path, 'rb') as f:
            craw = f.read()
        verify_signature(PUBKEY, craw, sha_path + '.sig', f'{name}/crx.sha256')
        want_sha = craw.decode('ascii').strip().lower()

    crx_candidates = []
    root_crx = os.path.join(ROOT, os.path.basename(name) + '.crx')
    if os.path.isfile(root_crx):
        crx_candidates.append(root_crx)
    sib_crx = os.path.join(SIBLING, 'crx', meta['crx'])
    if os.path.isfile(sib_crx):
        crx_candidates.append(sib_crx)
    if not crx_candidates:
        if STRICT:
            fail(f'{name}: CRX yok ({meta["crx"]}) (--strict)')
        else:
            warn(f'{name}: CRX yok ({meta["crx"]})')
        continue

    bm_files = None
    bpath = os.path.join(ROOT, name, 'build_manifest.json')
    if os.path.isfile(bpath):
        try:
            with open(bpath, encoding='utf-8') as f:
                bm_files = json.load(f).get('files')
        except (OSError, ValueError):
            bm_files = None

    for cp in crx_candidates:
        try:
            v = crx_manifest_version(cp)
        except Exception as e:
            fail(f'{name}: CRX okunamadı ({cp}): {e}')
            continue
        if not SIG_ONLY and v != man_v:
            raise SystemExit(f'SÜRÜM KAYMASI: {name} CRX {v} != manifest {man_v} ({cp})')
        if want_sha is not None:
            got = sha256_file(cp)
            if got != want_sha:
                raise SystemExit(f'{name}: CRX sha256 crx.sha256 ile uyuşmuyor ({cp})')
        if bm_files and not SIG_ONLY:
            try:
                entries = crx_entries(cp)
            except Exception as e:
                fail(f'{name}: CRX girdileri okunamadı ({cp}): {e}')
                continue
            if entries != bm_files:
                raise SystemExit(f'{name}: CRX içeriği build_manifest ile uyuşmuyor ({cp})')
        ok(f'{name}: CRX sürümü + sha256 + girdi hash\'leri geçerli ({v})')

# 1d. drift kilidi — tek kaynak: crxlib.DRIFT_GROUPS (self-update.js + update-store.js/.cjs)
for _drift in drift_problems(ROOT):
    fail(_drift)
if not drift_problems(ROOT):
    ok('drift kilidi: %d grup bayt-eşit (%s)' % (
        len(DRIFT_GROUPS), ', '.join(label for label, _ in DRIFT_GROUPS)))

# README sürüm senkronu: her manifest sürümü README'de geçmeli
readme_path = os.path.join(ROOT, 'README.md')
if os.path.isfile(readme_path) and not SIG_ONLY:
    with open(readme_path, encoding='utf-8') as f:
        readme = f.read()
    for name, meta in EXTS.items():
        with open(os.path.join(ROOT, name, 'manifest.json'), encoding='utf-8') as f:
            man = json.load(f)
        if man.get('version') and man['version'] not in readme:
            fail(f'{name}: manifest sürümü {man["version"]} README.md içinde geçmiyor')
    ok('README sürüm senkronu kontrol edildi')

if not SIG_ONLY:
    # 2..6: JS/CSS/README/rebrand taramalari yalniz --strict (tam) modda;
    # --sig-only yalniz imza zinciri + surum/xml paritesi yapar.
    # 2. JS sözdizimi + yasaklı desenler
    js_files = []
    for base, _dirs, files in os.walk(ROOT):
        if any(part in ('node_modules', '.git', 'proj-tmp', '.freepi') for part in base.split(os.sep)):
            continue
        for fn in files:
            # .cjs da taranir: kok package.json "type":"module" altinda CommonJS
            # dosyalar (update-store.cjs) bu uzantiyi tasir; sinirdizimi/desen kapsami tam olsun.
            if fn.endswith(('.js', '.cjs')):
                js_files.append(os.path.join(base, fn))

    for path in sorted(js_files):
        rel = os.path.relpath(path, ROOT)
        try:
            r = subprocess.run(['node', '--check', path], capture_output=True, text=True)
            if r.returncode != 0:
                fail(f'JS sözdizimi: {rel}\n{r.stderr.strip()}')
        except FileNotFoundError:
            warn('node bulunamadı, sözdizimi atlandı')
            break
        with open(path, encoding='utf-8', errors='replace') as f:
            src = f.read()
        for pat in (r'\beval\s*\(', r'\bnew\s+Function\b', r'document\.write\s*\(', r'\.outerHTML\s*='):
            if re.search(pat, src):
                fail(f'Yasaklı desen {pat} -> {rel}')
    if js_files:
        ok(f'{len(js_files)} JS dosyası sözdizimi ve yasaklı desen taraması temiz')

    # 3. CSS denge + rapor
    css_files = []
    for base, _dirs, files in os.walk(ROOT):
        if any(part in ('node_modules', '.git', 'proj-tmp', '.freepi') for part in base.split(os.sep)):
            continue
        for fn in files:
            if fn.endswith('.css'):
                css_files.append(os.path.join(base, fn))

    total_important = 0
    for path in sorted(css_files):
        rel = os.path.relpath(path, ROOT)
        with open(path, encoding='utf-8', errors='replace') as f:
            src = f.read()
        if src.count('{') != src.count('}'):
            fail(f'CSS süslü parantez dengesiz: {rel}')
        # Çift '@' ("@@media", "@@keyframes") geçersiz at-rule'dır; tarayıcı bloğu düşürür.
        if '@@' in src:
            fail(f'CSS geçersiz at-rule (çift @): {rel}')
        total_important += src.count('!important')
    ok(f'{len(css_files)} CSS dosyası denge kontrolünden geçti ({total_important} !important)')

    # Ö1: sayım enjeksiyon yoluna bağlı. Shadow'a enjekte edilen CSS dosyasının
    # TÜM kuralları shadow-enjekte; host'a <link>/<style> ile girenler host-enjekte.
    SHADOW_INJECTED_CSS = set(SHADOW_INJECTED_CSS)

    def _rule_count(src):
        s2 = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
        return len(re.findall(r'[^{}@]+\{', s2))

    total_rules = 0
    for path in sorted(css_files):
        with open(path, encoding='utf-8', errors='replace') as f:
            total_rules += _rule_count(f.read())

    host_inj_rules = 0
    shadow_inj_rules = 0
    for path in sorted(css_files):
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        with open(path, encoding='utf-8', errors='replace') as f:
            src = f.read()
        c = _rule_count(src)
        if rel in SHADOW_INJECTED_CSS:
            shadow_inj_rules += c
        else:
            host_inj_rules += c
    if host_inj_rules + shadow_inj_rules != total_rules:
        fail(f'CSS kural sayımı kayıp: host {host_inj_rules} + shadow {shadow_inj_rules} != {total_rules}')
    ok(f'host-enjekte kural: {host_inj_rules}; shadow-enjekte kural: {shadow_inj_rules} (toplam {total_rules})')

    # Ö2: takipli metin dosyasında CRLF kalmamalı (imza/hash kararlılığı).
    BINARY_EXT = ('.crx', '.png', '.jpg', '.jpeg', '.webp', '.sig')
    try:
        tracked = subprocess.run(['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True).stdout.splitlines()
    except FileNotFoundError:
        tracked = []
    crlf_files = []
    for rel in tracked:
        if rel.endswith(BINARY_EXT):
            continue
        fp = os.path.join(ROOT, *rel.split('/'))
        if not os.path.isfile(fp):
            continue
        with open(fp, 'rb') as f:
            if bytes([13, 10]) in f.read():
                crlf_files.append(rel)
    if crlf_files:
        warn(f'CRLF satır sonu takipli metin dosyasında: {len(crlf_files)} dosya ({crlf_files[0]} ...)')
    else:
        ok('CRLF kontrolü: takipli metin dosyalarında CRLF yok')

    # G5b/G5c anti-drift: rapordaki sayılar grep sayılarıyla eşleşmeli.
    rep_path = os.path.join(ROOT, 'docs', 'important-report.md')
    if os.path.isfile(rep_path):
        with open(rep_path, encoding='utf-8') as f:
            rep_src = f.read()
        for label, marker, actual in (
            ('TOPLAM_IMPORTANT', r'TOPLAM_IMPORTANT=(\d+)', total_important),
            ('HOST_INJEKTE_KURAL', r'HOST_INJEKTE_KURAL=(\d+)', host_inj_rules),
            ('SHADOW_INJEKTE_KURAL', r'SHADOW_INJEKTE_KURAL=(\d+)', shadow_inj_rules),
        ):
            mm = re.search(marker, rep_src)
            if not mm:
                warn(f'important-report.md: {label} satırı yok')
            elif int(mm.group(1)) != actual:
                warn(f'important-report.md {label}={mm.group(1)} != grep {actual}')

    # 4. Marka artığı taraması (kaynak kodda)
    for path in sorted(js_files):
        rel = os.path.relpath(path, ROOT)
        with open(path, encoding='utf-8', errors='replace') as f:
            src = f.read()
        if '__cg_' in src:
            fail(f'Rebrand artığı __cg_ -> {rel}')
    ok('Rebrand artığı taraması temiz (__cg_ yok)')

    # 5. widget.css host DOM kuralı yasağı (G24)
    XENFORO_FIRST = re.compile(
        r'^(html|body|#p-[\w-]+|\.p-[\w-]+|\.message|\.block-container|\.block|\.node|\.structItem|'
        r'\.menu|\.tabs|\.button|\.avatar|\.comment|\.contentRow|\.actionBar|\.dataList|\.hScroller|\.silk)',
        re.I)

    for base, _dirs, files in os.walk(ROOT):
        if any(part in ('node_modules', '.git', 'proj-tmp', '.freepi') for part in base.split(os.sep)):
            continue
        for fn in files:
            if fn != 'widget.css':
                continue
            wp = os.path.join(base, fn)
            wsrc = re.sub(r'/\*.*?\*/', '', open(wp, encoding='utf-8', errors='replace').read(), flags=re.S)
            for m in re.finditer(r'([^{}@]+)\{([^{}]*)\}', wsrc):
                head = m.group(1).strip()
                for part in head.split(','):
                    first = re.split(r'[\s>+~]', part.strip())[0] if part.strip() else ''
                    if first and XENFORO_FIRST.match(first):
                        fail(f'{os.path.relpath(wp, ROOT)}: host DOM seçicisi -> {first}')
                        break
    ok('widget.css host DOM kuralı taraması temiz')

    # 6. rkGet lint (G28): shadow'a taşınmış id'ler document.getElementById ile aranmasın
    _SHADOW_LINT_DIRS = ['Roketatar Discord', 'Roketatar Tema']
    for d in _SHADOW_LINT_DIRS:
        wp = os.path.join(ROOT, d, 'widget.js')
        if not os.path.isfile(wp):
            continue
        src = open(wp, encoding='utf-8', errors='replace').read()
        moved_ids = set(re.findall(r"rkGet\(\s*['\"]([\w-]+)['\"]\s*\)", src))
        for _id in sorted(moved_ids):
            if re.search(r"document\.getElementById\(\s*['\"]" + re.escape(_id) + r"['\"]\s*\)", src):
                fail(f'{d}/widget.js: shadow id {_id} document.getElementById ile çekiliyor')
        if moved_ids:
            ok(f'{d}/widget.js: rkGet lint temiz ({len(moved_ids)} shadow id)')

    # 7. Tema flyout shadow id lint: shadow'a taşınmış id'ler document.getElementById ile aranmasın
    _THEME_SHADOW_IDS = {
        'theme-flyout-close', 'theme-flyout-pal-name', 'theme-flyout-bg-name',
        'theme-flyout-fx', 'theme-flyout-enable',
    }
    _st_path = os.path.join(ROOT, 'Roketatar Tema', 'soft-theme.js')
    if os.path.isfile(_st_path):
        _st_src = open(_st_path, encoding='utf-8', errors='replace').read()
        for _id in sorted(_THEME_SHADOW_IDS):
            if re.search(r"document\.getElementById\(\s*['\"]" + re.escape(_id) + r"['\"]\s*\)", _st_src):
                fail(f'Roketatar Tema/soft-theme.js: shadow id {_id} document.getElementById ile çekiliyor')
        ok(f'Roketatar Tema/soft-theme.js: flyout shadow id lint temiz ({len(_THEME_SHADOW_IDS)} id)')

print()
if errors:
    print(f'SONUÇ: {len(errors)} HATA, {len(warnings)} UYARI')
    sys.exit(1)
print(f'SONUÇ: TEMİZ ({len(warnings)} uyarı)')
