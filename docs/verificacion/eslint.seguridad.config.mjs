// Análisis estático de seguridad con eslint-plugin-security (no es dependencia del proyecto).
// Uso, desde la raíz del repositorio (la primera línea instala la herramienta en una carpeta temporal):
//   mkdir -p /tmp/seguridad && (cd /tmp/seguridad && npm init -y >/dev/null && npm i eslint-plugin-security)
//   cp docs/verificacion/eslint.seguridad.config.mjs /tmp/seguridad/ && bash docs/verificacion/analisis_seguridad.sh
import security from 'eslint-plugin-security';

export default [
  security.configs.recommended,
  {
    files: ['**/*.js', '**/*.jsx', '**/*.mjs'],
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
    // El código del cliente comenta una regla de react-hooks que esta configuración no carga; se define vacía para que no cuente como error.
    plugins: { 'react-hooks': { rules: { 'exhaustive-deps': { create: () => ({}) } } } },
  },
];
