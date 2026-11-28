module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:react/recommended',
    'plugin:react/jsx-runtime',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', 'dist-standalone', '.eslintrc.cjs'],
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  settings: { react: { version: '18.2' } },
  plugins: ['react-refresh'],
  rules: {
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    // Internal sub-components only, no public API — PropTypes add no value here
    'react/prop-types': 'off',
  },
  overrides: [
    {
      // Build tooling runs in Node, not the browser
      files: ['vite.config.js', 'tailwind.config.js', 'postcss.config.js'],
      env: { node: true },
    },
  ],
}
