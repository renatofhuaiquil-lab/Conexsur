#!/bin/sh
# Ejecuta ops/respaldo.sh todos los días a la hora HORA_RESPALDO (hh, hora del contenedor; por defecto 03).
# Con SOLO_ESPERA=1 imprime los segundos que faltan para la próxima ejecución y termina (para probar el cálculo).
set -eu
HORA="${HORA_RESPALDO:-03}"
quitar_ceros() { v=$(echo "$1" | sed 's/^0*//'); echo "${v:-0}"; }

segundos_hasta_proxima() {
  h=$(quitar_ceros "$(date +%H)"); m=$(quitar_ceros "$(date +%M)"); s=$(quitar_ceros "$(date +%S)")
  ahora=$((h * 3600 + m * 60 + s))
  objetivo=$(($(quitar_ceros "$HORA") * 3600))
  espera=$((objetivo - ahora))
  [ "$espera" -gt 0 ] || espera=$((espera + 86400))
  echo "$espera"
}

if [ "${SOLO_ESPERA:-0}" = "1" ]; then segundos_hasta_proxima; exit 0; fi

while true; do
  sleep "$(segundos_hasta_proxima)"
  sh /ops/respaldo.sh || echo "ERROR: el respaldo falló" >&2
done
