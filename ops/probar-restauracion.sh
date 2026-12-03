#!/bin/sh
# Prueba de restauración: respalda la base de DATABASE_URL, la restaura en una base nueva y compara
# las filas de cada tabla. Termina con código 0 solo si todas coinciden.
# Variables: DATABASE_URL (base de origen), URL_ADMIN (conexión con permiso para crear bases, p. ej. .../postgres).
set -eu
: "${DATABASE_URL:?Falta DATABASE_URL}"; : "${URL_ADMIN:?Falta URL_ADMIN}"
aqui=$(dirname "$0")
tmp=$(mktemp -d); trap 'rm -rf "$tmp"; psql -q "$URL_ADMIN" -c "DROP DATABASE IF EXISTS conexsur_restauracion" >/dev/null 2>&1 || true' EXIT
destino="$(echo "$DATABASE_URL" | sed 's#/[^/]*$#/conexsur_restauracion#')"

echo "1. Respaldando la base de origen"
DESTINO="$tmp" RETENCION=1 "$aqui/respaldo.sh"
archivo=$(ls "$tmp"/conexsur_*.sql.gz)
echo "2. Creando una base vacía para la restauración"
psql -q "$URL_ADMIN" -c "DROP DATABASE IF EXISTS conexsur_restauracion" -c "CREATE DATABASE conexsur_restauracion"
echo "3. Restaurando el respaldo"
"$aqui/restaurar.sh" "$archivo" "$destino"
echo "4. Comparando filas por tabla (origen y restauración)"
psql -At -f "$aqui/contar_filas.sql" "$DATABASE_URL" > "$tmp/origen.txt"
psql -At -f "$aqui/contar_filas.sql" "$destino" > "$tmp/restaurada.txt"
cat "$tmp/origen.txt"
if diff -q "$tmp/origen.txt" "$tmp/restaurada.txt" >/dev/null; then
  echo "RESULTADO: restauración correcta, $(wc -l < "$tmp/origen.txt") tablas con las mismas filas."
else
  echo "RESULTADO: FALLÓ, hay diferencias:"; diff "$tmp/origen.txt" "$tmp/restaurada.txt"; exit 1
fi
