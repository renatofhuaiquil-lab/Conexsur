#!/bin/sh
# Respaldo de la base de datos de CONEXSUR (RNF-08).
# Variables: DATABASE_URL (obligatoria), DESTINO (por defecto /respaldos), RETENCION (por defecto 7 respaldos).
set -eu
: "${DATABASE_URL:?Falta DATABASE_URL}"
DESTINO="${DESTINO:-/respaldos}"
RETENCION="${RETENCION:-7}"

mkdir -p "$DESTINO"
base="$DESTINO/conexsur_$(date +%Y%m%d_%H%M%S)"
trap 'rm -f -- "$base.sql" "$base.sql.gz.tmp"' EXIT

pg_dump --no-owner --no-privileges -f "$base.sql" "$DATABASE_URL"
gzip -9 -c "$base.sql" > "$base.sql.gz.tmp"
gzip -t "$base.sql.gz.tmp"          # verifica que el archivo comprimido está íntegro
mv "$base.sql.gz.tmp" "$base.sql.gz"

# Retención: se conservan solo los RETENCION respaldos más recientes.
ls -1t "$DESTINO"/conexsur_*.sql.gz | tail -n +"$((RETENCION + 1))" | while read -r viejo; do rm -f -- "$viejo"; done

echo "Respaldo creado: $base.sql.gz"
