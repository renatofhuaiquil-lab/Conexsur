#!/bin/sh
# Restaura un respaldo en una base de datos VACÍA.
# Uso: ops/restaurar.sh <archivo.sql.gz> <url_de_la_base_destino>
set -eu
[ "$#" -eq 2 ] || { echo "Uso: $0 <archivo.sql.gz> <url_destino>" >&2; exit 2; }
archivo="$1"; destino="$2"
[ -f "$archivo" ] || { echo "No existe el archivo $archivo" >&2; exit 1; }
gzip -t "$archivo"
gzip -dc "$archivo" | psql -v ON_ERROR_STOP=1 -q "$destino" > /dev/null
echo "Restauración completada en la base indicada."
