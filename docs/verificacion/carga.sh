#!/usr/bin/env bash
# Prueba de carga LOCAL de la API (no es una medición de un servidor real).
# Requisitos: API en http://localhost:3000 con los datos de demostración (cd server && npm run dev) y Node 22.
# Uso (desde la raíz del repositorio): bash docs/verificacion/carga.sh [segundos] [conexiones]
# Autocannon se descarga con npx; no es dependencia del proyecto.
set -euo pipefail
API=http://localhost:3000/api
SEG=${1:-10}
CON=${2:-50}
JAR=$(mktemp)
echo "PRUEBA DE CARGA LOCAL DE LA API DE CONEXSUR"
echo "Fecha: $(date '+%Y-%m-%d %H:%M') | Node $(node --version) | $(uname -sm) | CPU: $(nproc) núcleos"
echo "Parámetros: $CON conexiones simultáneas durante $SEG s por endpoint, sesión de administrador (una sola vez)"
echo "Volumen de datos: el de demostración (8 clientes, 11 visitas, 3 pagos y 31 boletas); solo lecturas. Con más datos los tiempos serían mayores."
echo "La API, la base y el generador de carga corren en la misma máquina, por lo que los valores son una referencia."
curl -s -o /dev/null -c "$JAR" -H 'Content-Type: application/json' -H 'Origin: http://localhost:5173' \
  -d '{"correo":"admin@conexsur.cl","clave":"Demo1234!"}' "$API/auth/login"
COOKIE=$(awk '$6=="sesion"{print "sesion="$7}' "$JAR")
[ -n "$COOKIE" ] || { echo "No se pudo iniciar sesión"; exit 1; }
CLIENTE=$(curl -s -H "Cookie: $COOKIE" "$API/clientes?limite=1" | sed -E 's/.*"clientes":\[\{"id":"([^"]+)".*/\1/')
DESDE=$(date -d 'monday' +%F 2>/dev/null || date +%F); HASTA=$(date -d "$DESDE +6 days" +%F)
FALLAS=0
for RUTA in /salud /resumen "/clientes?limite=20" /planes "/pagos" "/boletas?clienteId=$CLIENTE" "/visitas?desde=$DESDE&hasta=$HASTA"; do
  echo; echo "=== GET ${RUTA%%\?*} ==="
  SAL=$(npx --yes autocannon -c "$CON" -d "$SEG" -H "Cookie: $COOKIE" "$API$RUTA" 2>&1)
  echo "$SAL" | grep -E "Stat .*Max|Latency|Req/Sec|requests in|non 2xx" | grep -v "1%" | sed 's/│/|/g' | tr -s ' '
  if echo "$SAL" | grep -q "non 2xx"; then echo "ERROR: hubo respuestas que no son 2xx; la medición no es válida"; FALLAS=1; fi
done
rm -f "$JAR"
[ "$FALLAS" = 0 ] && echo && echo "Todas las respuestas fueron 2xx." || exit 1
