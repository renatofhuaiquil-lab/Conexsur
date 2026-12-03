"""Prueba de humo del cliente web (no modifica datos de negocio).

Qué hace: con un navegador real (Chrome controlado por Playwright) inicia sesión con cada uno de los tres roles de
demostración, abre las pantallas principales y revisa que cada una cargue, que no haya errores de consola de la
aplicación ni respuestas HTTP de error inesperadas, y que las redirecciones de acceso sean correctas
(cliente -> /admin vuelve al portal; sin sesión -> /login). No crea ni modifica clientes, visitas ni pagos; lo único que
deja son los registros de auditoría de cada inicio de sesión.

Qué NO es: no son pruebas unitarias ni de interfaz con aserciones sobre cada componente; el cliente web no tiene
pruebas automáticas de ese tipo. Es una comprobación rápida de que las pantallas abren con datos reales.

Requisitos: PostgreSQL con los datos de demostración, API en marcha (cd server && npm run dev), cliente en marcha
(cd client && npm run dev -- --host 127.0.0.1), `pip install playwright` y Google Chrome instalado.
Variables opcionales: BASE (por defecto http://localhost:5173) y CHROME (ruta del ejecutable de Chrome).
Uso: python3 docs/verificacion/humo_pantallas.py
"""

import os
import sys
from datetime import datetime

from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:5173')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
CLAVE = 'Demo1234!'

PLAN = [
    ('admin@conexsur.cl', 'administrador', 1280, 900, [
        ('/admin', 'Resumen'),
        ('/admin/clientes', 'Clientes'),
        ('/admin/calendario', 'Calendario'),
        ('/admin/pagos', 'Pagos'),
    ]),
    ('tecnico@conexsur.cl', 'tecnico', 390, 844, [
        ('/tecnico', 'Mi agenda'),
    ]),
    ('cliente@conexsur.cl', 'cliente', 390, 844, [
        ('/portal', 'Fibra'),
        ('/portal/visitas', 'Visitas'),
        ('/portal/visitas/nueva', 'Agendar'),
        ('/portal/pagos', 'Pagos'),
    ]),
]

resultados = []
print(f'PRUEBA DE HUMO DEL CLIENTE WEB | {datetime.now():%Y-%m-%d %H:%M} | {BASE}')


def registrar(nombre, ok, detalle=''):
    resultados.append((nombre, ok, detalle))
    print(('OK     ' if ok else 'FALLA  ') + nombre + (' - ' + detalle if detalle else ''))


with sync_playwright() as p:
    nav = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx0 = nav.new_context()
    r = ctx0.request.get(BASE + '/favicon.svg')
    registrar('favicon: /favicon.svg responde 200 como imagen SVG', r.status == 200 and 'svg' in r.headers.get('content-type', ''), f'{r.status} {r.headers.get("content-type", "")}')
    ctx0.close()
    for correo, rol, ancho, alto, rutas in PLAN:
        ctx = nav.new_context(viewport={'width': ancho, 'height': alto})
        pag = ctx.new_page()
        errores_consola, http_malos = [], []
        pag.on('console', lambda m, e=errores_consola: e.append(m.text) if m.type == 'error' else None)
        pag.on('pageerror', lambda x, e=errores_consola: e.append('pageerror: ' + str(x)))
        pag.on('response', lambda r, h=http_malos: h.append(f'{r.status} {r.url}') if r.status >= 400 else None)

        pag.goto(BASE + '/login')
        pag.get_by_label('Correo').fill(correo)
        pag.get_by_label('Clave', exact=True).fill(CLAVE)
        pag.get_by_role('button', name='Ingresar').click()
        pag.wait_for_timeout(1500)
        registrar(f'{rol}: inicio de sesión', '/login' not in pag.url, pag.url)

        for ruta, texto in rutas:
            pag.goto(BASE + ruta)
            pag.wait_for_timeout(1200)
            ok = ruta in pag.url and pag.get_by_text(texto).count() > 0
            registrar(f'{rol}: {ruta}', ok, f'URL final {pag.url}; texto «{texto}» presente: {pag.get_by_text(texto).count() > 0}')

        if rol == 'administrador':
            # navegación por enlace (react-router) hasta la ficha de un cliente
            pag.goto(BASE + '/admin/clientes')
            pag.wait_for_timeout(1000)
            pag.locator('a[href^="/admin/clientes/"]').first.click()
            pag.wait_for_timeout(1200)
            registrar('administrador: ficha de cliente por enlace', '/admin/clientes/' in pag.url, pag.url)
            # el cliente no entra al área de administración
        if rol == 'cliente':
            pag.goto(BASE + '/admin')
            pag.wait_for_timeout(1000)
            registrar('cliente: /admin lo redirige al portal', '/portal' in pag.url, pag.url)

        # Respuestas esperadas: 401 de /api/auth/me antes de iniciar sesión (así la aplicación averigua si hay sesión).
        inesperadas = [h for h in http_malos if not (h.startswith('401 ') and h.endswith('/api/auth/me'))]
        print('   respuestas de error observadas:', http_malos)
        # Los errores de consola «Failed to load resource» corresponden a esas mismas respuestas; se revisan arriba.
        otros = [e for e in errores_consola if 'Failed to load resource' not in e]
        registrar(f'{rol}: sin errores de consola de la aplicación', not otros, '; '.join(otros)[:200])
        registrar(f'{rol}: sin respuestas HTTP de error inesperadas', not inesperadas, '; '.join(inesperadas)[:300])
        ctx.close()

    # sin sesión
    ctx = nav.new_context()
    pag = ctx.new_page()
    pag.goto(BASE + '/admin')
    pag.wait_for_timeout(1000)
    registrar('sin sesión: /admin lleva a /login', '/login' in pag.url, pag.url)
    ctx.close()
    nav.close()

fallas = [r for r in resultados if not r[1]]
print(f'\n{len(resultados) - len(fallas)} de {len(resultados)} comprobaciones correctas')
sys.exit(1 if fallas else 0)
