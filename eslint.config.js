// eslint.config.js - static analysis for CareerConnect (SOEN 341, Sprint 4, section 5.3)
// Run from the project root:  server/node_modules/.bin/eslint .
// or from the server folder:  npm run lint
// Only the "eslint" package is needed (no extra packages to install).

// Variables the browser and Node.js give us for free (so "no-undef" does not complain).
const browserGlobals = {
  window: 'readonly', document: 'readonly', fetch: 'readonly', localStorage: 'readonly',
  sessionStorage: 'readonly', location: 'readonly', history: 'readonly', navigator: 'readonly',
  alert: 'readonly', confirm: 'readonly', prompt: 'readonly', console: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly',
  URL: 'readonly', URLSearchParams: 'readonly', FormData: 'readonly', Option: 'readonly',
  Blob: 'readonly', File: 'readonly', FileReader: 'readonly', Image: 'readonly', Event: 'readonly',
  CustomEvent: 'readonly', MutationObserver: 'readonly', IntersectionObserver: 'readonly',
  requestAnimationFrame: 'readonly', getComputedStyle: 'readonly', AbortController: 'readonly',
  Headers: 'readonly', Request: 'readonly', Response: 'readonly', DOMParser: 'readonly', AbortSignal: 'readonly',
  HTMLElement: 'readonly', Node: 'readonly', matchMedia: 'readonly', crypto: 'readonly'
};

const nodeGlobals = {
  require: 'readonly', module: 'writable', exports: 'writable', process: 'readonly',
  __dirname: 'readonly', __filename: 'readonly', console: 'readonly', Buffer: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly',
  setImmediate: 'readonly', URL: 'readonly', URLSearchParams: 'readonly', fetch: 'readonly',
  FormData: 'readonly', Blob: 'readonly', AbortController: 'readonly', Headers: 'readonly',
  Request: 'readonly', Response: 'readonly', TextEncoder: 'readonly', TextDecoder: 'readonly', AbortSignal: 'readonly'
};

// The rules: real bugs are errors, style and maintainability issues are warnings.
const rules = {
  // bugs
  'no-undef': 'error',
  'no-redeclare': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-duplicate-case': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-self-assign': 'error',
  'no-cond-assign': 'error',
  'no-const-assign': 'error',
  'no-func-assign': 'error',
  'no-import-assign': 'error',
  'no-obj-calls': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  'no-unsafe-negation': 'error',
  // vulnerabilities (dangerous ways of running text as code)
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  'no-script-url': 'error',
  // code smells and maintainability
  'no-unused-vars': ['warn', { args: 'after-used', caughtErrors: 'none' }],
  'no-empty': 'warn',
  'eqeqeq': ['warn', 'smart'],
  'no-var': 'warn',
  'prefer-const': 'warn',
  'no-shadow': 'warn',
  'no-useless-escape': 'warn',
  'no-prototype-builtins': 'warn'
};

module.exports = [
  // Files that are not our code
  { ignores: ['**/node_modules/**', 'server/uploads/**', 'server/resume-api/**', '**/*.db', 'Sprint_Deliverables/**'] },

  // Backend (Node.js, CommonJS)
  {
    files: ['server/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: nodeGlobals },
    rules
  },

  // Frontend (runs in the browser)
  {
    files: ['public/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: browserGlobals },
    rules
  }
];