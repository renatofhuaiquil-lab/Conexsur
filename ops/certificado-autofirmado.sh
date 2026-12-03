#!/bin/sh
# Genera un certificado AUTOFIRMADO en ./certs, solo para probar el despliegue con HTTPS (el navegador mostrará una advertencia).
# En producción se usa un certificado real (Let's Encrypt): ver docs/DESPLIEGUE_HTTPS.md.
set -eu
dominio="${1:-localhost}"
mkdir -p certs
openssl req -x509 -nodes -newkey rsa:2048 -days 30 -keyout certs/privkey.pem -out certs/fullchain.pem \
  -subj "/CN=$dominio" -addext "subjectAltName=DNS:$dominio"
chmod 600 certs/privkey.pem
echo "Certificado de prueba creado en ./certs para $dominio (vence en 30 días)."
