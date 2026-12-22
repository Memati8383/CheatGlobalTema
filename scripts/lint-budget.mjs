#!/usr/bin/env node
// CI lint bütçesi: mevcut uyarı sayısını aşan yeni ihlal olursa fail.
// Kullanım: node scripts/lint-budget.mjs           (bütçeyi denetle)
//           node scripts/lint-budget.mjs --update  (bütçeyi güncelle)
// Bütçe: .eslint-budget.json — { warnings: N }.
import { ESLint } from 'eslint';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const TARGETS = ['Roketatar Tema/**/*.js', 'Roketatar Discord/**/*.js'];
const BUDGET_PATH = '.eslint-budget.json';

async function countWarnings() {
    const eslint = new ESLint();
    const results = await eslint.lintFiles(TARGETS);
    let warnings = 0;
    let errors = 0;
    for (const f of results) {
        for (const m of f.messages) {
            if (m.severity === 2) errors++;
            else warnings++;
        }
    }
    return { warnings, errors };
}

const now = await countWarnings();
if (now.errors > 0) {
    console.error(`lint-budget: ${now.errors} hata var`);
    process.exit(1);
}
if (process.argv.includes('--update')) {
    writeFileSync(BUDGET_PATH, JSON.stringify({ warnings: now.warnings }, null, 2) + '\n');
    console.log(`lint-budget: bütçe güncellendi -> ${now.warnings}`);
    process.exit(0);
}
const budget = existsSync(BUDGET_PATH) ? JSON.parse(readFileSync(BUDGET_PATH, 'utf8')) : { warnings: 0 };
if (now.warnings > budget.warnings) {
    console.error(`lint-budget: uyarı ${now.warnings} > bütçe ${budget.warnings}`);
    process.exit(1);
}
console.log(`lint-budget: OK (${now.warnings}/${budget.warnings})`);
