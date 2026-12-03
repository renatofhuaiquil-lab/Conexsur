#!/usr/bin/env bash
# Corre eslint-plugin-security sobre server/src y client/src. Requiere la preparación indicada en eslint.seguridad.config.mjs.
set -uo pipefail
RAIZ=$(cd "$(dirname "$0")/../.." && pwd)
CFG=/tmp/seguridad/eslint.seguridad.config.mjs
echo "ANÁLISIS ESTÁTICO DE SEGURIDAD (eslint-plugin-security $(node -p "require('/tmp/seguridad/node_modules/eslint-plugin-security/package.json').version"))"
echo "Fecha: $(date '+%Y-%m-%d %H:%M') | Node $(node --version)"
for D in server client; do
  echo; echo "=== $D/src ==="
  (cd "$RAIZ/$D" && "$RAIZ/server/node_modules/.bin/eslint" --no-config-lookup -c "$CFG" src 2>&1 | grep -v -E "MODULE_TYPELESS|Reparsing|To eliminate|trace-warnings|^$" )
done
