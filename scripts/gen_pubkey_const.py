#!/usr/bin/env python3
"""Roketatar — pinli Ed25519 public key sabitlerini tek kaynaktan üretir.

Tek kaynak: keys/update_signing.pub (32 bayt ham Ed25519 public key).
Üretilen bloklar:
  - build_update.py : UPDATE_PUBKEY_SPKI_B64
  - Roketatar Tema/self-update.js : RK_UPDATE_PUBKEY_SPKI
    (Discord kopyası verify.py'deki drift kilidiyle aynıdır: kaynak Tema)

Kullanım:
  python scripts/gen_pubkey_const.py --check   # fark varsa exit 1
  python scripts/gen_pubkey_const.py           # sabitleri yeniden yazar
"""
import argparse
import base64
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PUB_PATH = os.path.join(ROOT, "keys", "update_signing.pub")

SPKI_PREFIX = bytes.fromhex("302a300506032b6570032100")
MARKER = "GENERATED — elle düzenlemeyin (scripts/gen_pubkey_const.py)"


def read_pubkey():
    with open(PUB_PATH, "rb") as f:
        raw = f.read()
    if len(raw) != 32:
        raise SystemExit(f"keys/update_signing.pub 32 bayt değil ({len(raw)} bayt)")
    return raw


def spki_b64(pub_raw):
    return base64.b64encode(SPKI_PREFIX + pub_raw).decode("ascii")


def targets():
    return [
        (os.path.join(ROOT, "build_update.py"),
         r'(# ' + re.escape(MARKER) + r'\n)?UPDATE_PUBKEY_SPKI_B64\s*=\s*["\'][A-Za-z0-9+/=]+["\']',
         lambda v: f"# {MARKER}\nUPDATE_PUBKEY_SPKI_B64 = \"{v}\""),
        (os.path.join(ROOT, "Roketatar Tema", "self-update.js"),
         r'(// ' + re.escape(MARKER) + r'\n)?const RK_UPDATE_PUBKEY_SPKI\s*=\s*[\'"][A-Za-z0-9+/=]+[\'"];?',
         lambda v: f"// {MARKER}\nconst RK_UPDATE_PUBKEY_SPKI = '{v}';"),
    ]


def render_expected(src, pattern, block_fn, value):
    new, n = re.subn(pattern, lambda m: block_fn(value), src, count=1)
    return new, n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="değişiklik varsa exit 1")
    args = ap.parse_args()

    value = spki_b64(read_pubkey())
    diffs = []
    for path, pattern, block_fn in targets():
        with open(path, encoding="utf-8") as f:
            src = f.read()
        new, n = render_expected(src, pattern, block_fn, value)
        if n != 1:
            raise SystemExit(f"sabit bloğu bulunamadı: {os.path.relpath(path, ROOT)}")
        if new != src:
            diffs.append(os.path.relpath(path, ROOT))
            if not args.check:
                with open(path, "w", encoding="utf-8", newline="") as f:
                    f.write(new)
    if args.check:
        if diffs:
            print("PUBKEY-SYNC: FARKLI -> " + ", ".join(diffs))
            return 1
        print("PUBKEY-SYNC: TEMIZ (" + value + ")")
        return 0
    print("PUBKEY-SYNC: yazildi -> " + (", ".join(diffs) if diffs else "degisiklik yok"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
