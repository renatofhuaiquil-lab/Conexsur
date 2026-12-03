#!/bin/bash
# Levanta CONEXSUR con HTTPS mediante túnel de Cloudflare (solo para demostración).
# Uso: bash ~/demo_conexsur.sh      Detener todo: Ctrl+C
RAIZ="${RAIZ:-$HOME/Downloads/Conexsur}"
CF="${CF:-$HOME/cloudflared/cloudflared}"
LOG=/tmp/cf_conexsur.log
CFPID=""

restaurar() {
  sed -i.bak "s|^ORIGEN_CLIENTE=.*|ORIGEN_CLIENTE=http://localhost:5173|" "$RAIZ/server/.env" && rm -f "$RAIZ/server/.env.bak"
}
limpiar() {
  echo; echo "Deteniendo todo..."
  [ -n "$CFPID" ] && kill "$CFPID" 2>/dev/null
  for p in 5173 3000; do lsof -ti :$p 2>/dev/null | xargs kill 2>/dev/null; done
  restaurar
  exit 0
}
trap limpiar INT TERM

pg_isready -q || { echo "PostgreSQL no está encendido."; exit 1; }
for p in 5173 3000; do
  if lsof -ti :$p >/dev/null 2>&1; then
    echo "El puerto $p ya está en uso. Cierra las otras terminales (Ctrl+C) y reintenta."; exit 1
  fi
done

echo "1/4 Iniciando cliente web..."
( cd "$RAIZ/client" && exec npx vite --config vite.tunel.config.js > /tmp/vite_conexsur.log 2>&1 ) &
for i in $(seq 1 30); do nc -z localhost 5173 2>/dev/null && break; sleep 1; done
nc -z localhost 5173 2>/dev/null || { echo "El cliente no arrancó. Ver /tmp/vite_conexsur.log"; limpiar; }

echo "2/4 Abriendo túnel HTTPS..."
URL=""
while [ -z "$URL" ]; do
  : > "$LOG"
  "$CF" tunnel --url http://localhost:5173 > "$LOG" 2>&1 &
  CFPID=$!
  for i in $(seq 1 25); do
    URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | grep -v '//api\.' | head -1)
    [ -n "$URL" ] && break
    kill -0 "$CFPID" 2>/dev/null || break
    sleep 1
  done
  if [ -z "$URL" ]; then
    kill "$CFPID" 2>/dev/null
    echo "   Cloudflare no respondió (suele ser 429). Reintentando en 30 s..."
    sleep 30
  fi
done

echo "3/4 Iniciando API con la dirección del túnel..."
sed -i.bak "s|^ORIGEN_CLIENTE=.*|ORIGEN_CLIENTE=$URL|" "$RAIZ/server/.env" && rm -f "$RAIZ/server/.env.bak"
( cd "$RAIZ/server" && exec node --env-file=.env src/index.js > /tmp/api_conexsur.log 2>&1 ) &
for i in $(seq 1 30); do nc -z localhost 3000 2>/dev/null && break; sleep 1; done
nc -z localhost 3000 2>/dev/null || { echo "La API no arrancó. Ver /tmp/api_conexsur.log"; limpiar; }

echo "4/4 Listo."
echo
echo "  Dirección HTTPS:  $URL"
echo "  Cuentas: admin@conexsur.cl, tecnico@conexsur.cl, cliente@conexsur.cl (clave Demo1234!)"
echo "  Ctrl+C detiene todo."
echo
wait
