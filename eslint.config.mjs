import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';

/** @type {Partial<RulesConfig>} */
export const stylisticRules = {
    '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: true }],
    '@stylistic/indent': [
        'error',
        4,
        {
            SwitchCase: 1,
        },
    ],
    '@stylistic/max-len': ['error', {
        code: 120,
        ignoreComments: true,
        ignoreStrings: true,
        ignoreTemplateLiterals: true,
        ignoreRegExpLiterals: true,
    }],
    '@stylistic/quotes': ['error', 'single', { allowTemplateLiterals: 'always' }],
    '@stylistic/arrow-parens': ['error', 'as-needed'],
    '@stylistic/quote-props': ['error', 'as-needed'],
    '@stylistic/array-bracket-newline': ['error', 'consistent'],
    '@stylistic/key-spacing': 'error',
    '@stylistic/comma-dangle': ['error', 'always-multiline'],
    '@stylistic/space-in-parens': ['error', 'never'],
    '@stylistic/space-infix-ops': ['error'],
    '@stylistic/keyword-spacing': ['error'],
    '@stylistic/semi': ['error', 'always'],
    '@stylistic/semi-spacing': ['error'],
    '@stylistic/no-multi-spaces': ['error'],
    '@stylistic/no-extra-semi': ['error'],
    '@stylistic/no-whitespace-before-property': ['error'],
    '@stylistic/no-multiple-empty-lines': ['error'],
    '@stylistic/space-unary-ops': ['error'],
    '@stylistic/no-trailing-spaces': ['error', { ignoreComments: true }],
};

export default defineConfig([
    globalIgnores(['foundry/**/*', 'build/**/*']),
    {
        files: ['gulpfile.js', 'postcss.config.js'],
        languageOptions: { globals: globals.node },
    },
    {
        files: ['**/*.{js,mjs,cjs}'],
        plugins: {
            '@stylistic': stylistic,
        },
        languageOptions: {
            globals: {
                ...globals.browser,
                CONFIG: 'readonly',
                CONST: 'readonly',
                // Global classes
                Color: 'readonly',
                Handlebars: 'readonly',
                Hooks: 'readonly',
                PIXI: 'readonly',
                ProseMirror: 'readonly',
                Roll: 'readonly',
                // global namespaces
                canvas: 'readonly',
                foundry: 'readonly',
                game: 'readonly',
                ui: 'readonly',
                // global functions
                fromUuid: 'readonly',
                fromUuidSync: 'readonly',
                getDocumentClass: 'readonly',
                _del: 'readonly',
                _replace: 'readonly',
                _loc: 'readonly',
                // Documents
                ActiveEffect: 'readonly',
                Actor: 'readonly',
                BaseScene: 'readonly',
                ChatMessage: 'readonly',
                Combat: 'readonly',
                Combatant: 'readonly',
                Item: 'readonly',
                Macro: 'readonly',
                Scene: 'readonly',
                TokenDocument: 'readonly',
                RollTable: 'readonly',
                // Other
                Collection: 'readonly',
                FormDataExtended: 'readonly',
                TextEditor: 'readonly',
            },
        },
        rules: {
            'no-undef': 'error',
            'no-unused-vars': [
                'error',
                {
                    args: 'none',
                    destructuredArrayIgnorePattern: '^_',
                    varsIgnorePattern: '^_[A-Z]',
                    ignoreRestSiblings: true,
                },
            ],
            'array-callback-return': 'error',
            'getter-return': 'error',
            'no-async-promise-executor': 'error',
            'no-const-assign': 'error',
            'no-dupe-class-members': 'error',
            'no-dupe-keys': 'error',
            'no-extra-boolean-cast': 'error',
            'no-fallthrough': 'error',
            'no-global-assign': 'error',
            'no-redeclare': 'error',
            'no-unsafe-optional-chaining': 'error',
            'no-unused-private-class-members': 'error',
            'no-useless-assignment': 'error',
            'no-useless-escape': 'error',
            ...stylisticRules,
        },
    },
    {
        files: ['**/*.ts'],
        extends: [js.configs.recommended, tseslint.configs.recommended],
        plugins: {
            '@stylistic': stylistic,
        },
        rules: {
            ...stylisticRules,
        },
    },
]);
