// Roketatar — ESLint düz yapılandırma (flat config).
// Başlangıçta ihlaller `warn`; CI'da bütçe (--max-warnings) ile sıkılaştırılır.
import globals from 'globals';

export default [
    {
        ignores: ['node_modules/**', 'proj-tmp/**', 'artifacts/**', '.freepi/**', 'tests/**', '**/*.cjs']
    },
    {
        files: ['Roketatar Tema/**/*.js', 'Roketatar Discord/**/*.js', 'scripts/**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'script',
            globals: {
                ...globals.browser,
                ...globals.serviceworker,
                chrome: 'readonly',
                importScripts: 'readonly'
            }
        },
        rules: {
            // Boş catch bloğu: sessiz yutma görünür olsun.
            'no-empty': ['warn', { allowEmptyCatch: false }],
            // Çıplak innerHTML: değer vxEsc'ten geçmiyorsa görünür olsun.
            'no-restricted-syntax': [
                'warn',
                {
                    selector: "AssignmentExpression[left.property.name='innerHTML']",
                    message: 'innerHTML sink: değer kaçırılmış (vxEsc/esc) ya da sabit şablon olmalı.'
                },
                {
                    selector: "AssignmentExpression[left.property.name='outerHTML']",
                    message: 'outerHTML sink: değer kaçırılmış olmalı.'
                },
                {
                    selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
                    message: 'insertAdjacentHTML sink: değer kaçırılmış olmalı.'
                }
            ]
        }
    }
];
