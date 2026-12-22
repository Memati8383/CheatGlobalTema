#!/usr/bin/env python3
"""Roketatar — stats.json üretici + doküman şablonu (tek kaynak).

Kullanım:
  python scripts/gen_stats.py            # stats.json + şablonlu dokümanları yaz
  python scripts/gen_stats.py --check    # sayılar kaymışsa exit 1 (CI kapısı)

Tek kaynak: buradaki metrik hesapları. stats.json ve
docs/templates/*.tmpl -> README.md / docs/important-report.md dosyaları buradan basılır.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from crxlib import SHADOW_INJECTED_CSS  # noqa: E402
STATS_PATH = os.path.join(ROOT, "stats.json")
TEMPLATE_DIR = os.path.join(ROOT, "docs", "templates")

# Şablon -> çıktı eşleşmesi
DOCS = [
    ("README.md.tmpl", "README.md"),
    ("important-report.md.tmpl", os.path.join("docs", "important-report.md")),
]

SKIP_DIRS = {"node_modules", ".git", "proj-tmp", ".freepi", ".pytest_cache"}


def _walk_files(suffix):
    out = []
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for fn in files:
            if fn.endswith(suffix):
                out.append(os.path.join(base, fn))
    return sorted(out)


def _rule_count(src):
    s2 = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return len(re.findall(r"[^{}@]+\{", s2))


def _count_tests():
    py = 0
    for p in _walk_files(".py"):
        if not os.path.basename(p).startswith("test_"):
            continue
        with open(p, encoding="utf-8") as f:
            py += len(re.findall(r"^\s*def test_", f.read(), re.M))
    node = 0
    for p in _walk_files(".test.mjs"):
        with open(p, encoding="utf-8") as f:
            node += len(re.findall(r"^test\(", f.read(), re.M))
    return py, node


def _manifest_version(ext_dir):
    with open(os.path.join(ROOT, ext_dir, "manifest.json"), encoding="utf-8") as f:
        return json.load(f)["version"]


def compute_stats():
    css_files = _walk_files(".css")
    total_important = 0
    host_override_important = 0
    host_rules = 0
    shadow_rules = 0
    shadow_injected = set(SHADOW_INJECTED_CSS)
    for p in css_files:
        with open(p, encoding="utf-8", errors="replace") as f:
            src = f.read()
        total_important += src.count("!important")
        rel = os.path.relpath(p, ROOT).replace(os.sep, "/")
        if rel == "Roketatar Tema/css/host-override.css":
            host_override_important = src.count("!important")
        if rel in shadow_injected:
            shadow_rules += _rule_count(src)
        else:
            host_rules += _rule_count(src)
    py_tests, node_tests = _count_tests()
    return {
        "versions": {
            "tema": _manifest_version("Roketatar Tema"),
            "discord": _manifest_version("Roketatar Discord"),
        },
        "tests": {"python": py_tests, "node": node_tests},
        "css": {
            "files": len(css_files),
            "important_total": total_important,
            "important_host_override": host_override_important,
        },
        "rules": {
            "host_injected": host_rules,
            "shadow_injected": shadow_rules,
            "total": host_rules + shadow_rules,
        },
    }


def render(data):
    """stats.json -> şablon yer tutucuları."""
    flat = {
        "VERSION_TEMA": data["versions"]["tema"],
        "VERSION_DISCORD": data["versions"]["discord"],
        "TEST_PYTHON": data["tests"]["python"],
        "TEST_NODE": data["tests"]["node"],
        "CSS_FILES": data["css"]["files"],
        "IMPORTANT_TOTAL": data["css"]["important_total"],
        "IMPORTANT_HOST_OVERRIDE": data["css"]["important_host_override"],
        "RULES_HOST": data["rules"]["host_injected"],
        "RULES_SHADOW": data["rules"]["shadow_injected"],
        "RULES_TOTAL": data["rules"]["total"],
    }
    out = {}
    for tmpl_name, out_rel in DOCS:
        tp = os.path.join(TEMPLATE_DIR, tmpl_name)
        with open(tp, encoding="utf-8") as f:
            text = f.read()
        for k, v in flat.items():
            text = text.replace("{{" + k + "}}", str(v))
        out[out_rel] = text
    return out


def write_all(stats):
    with open(STATS_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(stats, ensure_ascii=False, indent=2, sort_keys=True) + "\n")
    for rel, text in render(stats).items():
        path = os.path.join(ROOT, *rel.split("/"))
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)


def check_all(stats):
    problems = []
    if not os.path.isfile(STATS_PATH):
        problems.append("stats.json yok")
    else:
        with open(STATS_PATH, encoding="utf-8") as f:
            on_disk = json.load(f)
        if on_disk != stats:
            problems.append("stats.json güncel değil")
    for rel, text in render(stats).items():
        path = os.path.join(ROOT, *rel.split("/"))
        if not os.path.isfile(path):
            problems.append("doküman yok: " + rel)
            continue
        with open(path, encoding="utf-8") as f:
            if f.read() != text:
                problems.append("doküman güncel değil: " + rel)
    return problems


def main(argv):
    stats = compute_stats()
    if "--check" in argv:
        problems = check_all(stats)
        if problems:
            print("STATS: BASARISIZ")
            for p in problems:
                print("  - " + p)
            print("  -> python scripts/gen_stats.py ile yeniden üret.")
            return 1
        print("STATS: TEMIZ")
        return 0
    write_all(stats)
    print("STATS: yazildi")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
