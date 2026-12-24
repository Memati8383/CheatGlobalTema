#!/usr/bin/env bash
# Roketatar — zorunlu yayın hattı.
# Sıra sabit: bump -> pack -> sign (pack içinde) -> verify -> check -> test.
# KEYS_DIR dışarıda tanımlı olmalı (ör. KEYS_DIR=/cevrimdisi/sifreli/keys ./deploy.sh patch).
set -euo pipefail

python3 build_update.py --bump "${1:-patch}" --pack
python3 verify.py --strict
python3 build_update.py --check
python3 -m unittest discover -s tests -v
