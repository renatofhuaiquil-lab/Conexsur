"""Captura las pantallas del sistema para docs/capturas/ (cliente, administrador y técnico).

Recorre el sistema real con Playwright: las pantallas de escritorio (administrador) con 1440 x 860 px y las
de teléfono (portal del cliente y agenda del técnico) con 390 x 844 px al doble de resolución. Para que las
pantallas de pagos tengan contenido, el script prepara antes unos pagos de ejemplo con la propia API y envía
una transferencia desde la pantalla del portal, como lo haría un cliente.

Uso (desde la raíz del repositorio):
  1. cd server && npm run semilla -- --limpiar     # deja la base de desarrollo con los datos de demostración
  2. npm run dev                                   # API en http://localhost:3000
  3. cd ../client && npm run dev                   # cliente en http://localhost:5173
  4. pip install playwright pillow && playwright install chromium
  5. python3 docs/verificacion/capturar_pantallas.py

ATENCIÓN: el paso 1 borra los datos de la base de desarrollo, y el script crea pagos de ejemplo en ella.
Variables opcionales: CLIENTE_BASE (por defecto http://localhost:5173), API_BASE (http://localhost:3000/api),
CHROME_PATH (ruta de un Chrome o Chromium instalado, si Playwright no tiene el suyo).
Los comprobantes que se suben son imágenes de ejemplo rotuladas como tales; no hay datos bancarios reales.
"""

import datetime
import http.cookiejar
import io
import json
import os
import tempfile
import urllib.error
import urllib.request

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

CLIENTE = os.environ.get('CLIENTE_BASE', 'http://localhost:5173')
API = os.environ.get('API_BASE', 'http://localhost:3000/api')
AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.normpath(os.path.join(AQUI, '..', 'capturas'))
CLAVE = 'Demo1234!'
HOY = datetime.date.today()
os.makedirs(SALIDA, exist_ok=True)


# ----------------------------------------------------------------------------- API (preparación)
class Sesion:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def llamar(self, metodo, ruta, cuerpo=None):
        cab = {'Origin': CLIENTE}
        datos = None
        if cuerpo is not None:
            datos = json.dumps(cuerpo).encode()
            cab['Content-Type'] = 'application/json'
        try:
            r = self.op.open(urllib.request.Request(API + ruta, data=datos, method=metodo, headers=cab))
            crudo, estado = r.read(), r.status
        except urllib.error.HTTPError as e:
            crudo, estado = e.read(), e.code
        return estado, (json.loads(crudo) if crudo else None)

    def entrar(self, correo):
        estado, _ = self.llamar('POST', '/auth/login', {'correo': correo, 'clave': CLAVE})
        assert estado == 200, f'No se pudo iniciar sesión con {correo}: {estado}'


def comprobante_ejemplo(ruta):
    """Imagen de un comprobante de ejemplo, rotulada como tal."""
    img = Image.new('RGB', (520, 700), 'white')
    d = ImageDraw.Draw(img)
    try:
        grande = ImageFont.truetype('DejaVuSans-Bold.ttf', 26)
        normal = ImageFont.truetype('DejaVuSans.ttf', 20)
    except OSError:
        grande = normal = ImageFont.load_default()
    d.rectangle([0, 0, 520, 90], fill=(15, 118, 110))
    d.text((24, 28), 'Comprobante de transferencia', fill='white', font=grande)
    filas = [('Banco de origen', 'Banco de ejemplo'), ('N.º de operación', 'EJ-00123456'), ('Fecha', HOY.strftime('%d-%m-%Y')),
             ('Monto', '$19.990'), ('Destino', 'CONEXSUR SpA'), ('Glosa', 'CNX-000001')]
    y = 140
    for k, v in filas:
        d.text((24, y), k, fill=(90, 100, 110), font=normal)
        d.text((24, y + 28), v, fill=(20, 30, 40), font=grande)
        y += 80
    d.text((24, 620), 'EJEMPLO PARA PRUEBAS.', fill=(180, 40, 40), font=normal)
    d.text((24, 650), 'NO ES UN COMPROBANTE REAL.', fill=(180, 40, 40), font=normal)
    img.save(ruta, 'PNG')


def preparar_pagos():
    """Deja un pago por rendir (cobro de un técnico) y otro aprobado (cobro del administrador) para la lista del administrador."""
    admin, tec = Sesion(), Sesion()
    admin.entrar('admin@conexsur.cl')
    tec.entrar('tecnico@conexsur.cl')
    admin.llamar('POST', '/boletas/generar', {'periodo': HOY.strftime('%Y-%m')})
    demo = Sesion()
    demo.entrar('cliente@conexsur.cl')
    inicio = demo.llamar('GET', '/portal/inicio')[1]
    id_demo = inicio['cliente']['id']
    assert inicio.get('boletaPendiente'), 'El cliente de demostración no tiene boleta pendiente: ejecuta antes npm run semilla -- --limpiar'
    _, lista = admin.llamar('GET', '/clientes?pagina=1&porPagina=50')
    activos = [c for c in lista['clientes'] if c.get('estadoServicio', c.get('estado')) == 'activo' and c.get('plan')]
    # El cliente de demostración paga desde la pantalla del portal; el efectivo se registra para otros dos clientes.
    candidatos = [c for c in activos if c['id'] != id_demo]
    hechos = 0
    for c in candidatos:
        _, bol = admin.llamar('GET', f'/boletas?clienteId={c["id"]}')
        pendientes = [b for b in bol['boletas'] if b['estado'] in ('pendiente', 'vencida')]
        if not pendientes or hechos >= 2:
            continue
        b = pendientes[0]
        cuerpo = {'clienteId': c['id'], 'boletaIds': [b['id']], 'montoClp': b['montoClp'], 'fechaPago': HOY.isoformat()}
        if hechos == 0:
            estado, _ = tec.llamar('POST', '/pagos/efectivo', {**cuerpo, 'folioRecibo': 'R-0101'})  # queda Por rendir
        else:
            estado, _ = admin.llamar('POST', '/pagos/efectivo', {**cuerpo, 'folioRecibo': 'R-0102'})  # queda Aprobado
        assert estado == 201, f'Efectivo: {estado}'
        hechos += 1
    assert hechos == 2, 'No se encontraron dos clientes con boleta pendiente'


# ----------------------------------------------------------------------------- Pantallas
def lanzar(p):
    # LANGUAGE hace que Chrome muestre en español sus propios controles (selector de fecha y de archivo).
    return p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=['--no-sandbox', '--lang=es-CL'],
                             env={**os.environ, 'LANGUAGE': 'es-CL:es', 'LC_ALL': 'es_CL.UTF-8'})


def contexto(b, **opciones):
    """Contexto en español de Chile: fechas como 01-12-2026 y zona horaria de Santiago."""
    return b.new_context(locale='es-CL', timezone_id='America/Santiago', **opciones)


def entrar(pg, correo):
    pg.goto(CLIENTE + '/login')
    pg.get_by_label('Correo').fill(correo)
    pg.get_by_label('Clave', exact=True).fill(CLAVE)
    pg.get_by_role('button', name='Ingresar').click()
    pg.wait_for_load_state('networkidle')
    pg.wait_for_timeout(800)


def foto(pg, nombre, completa=False):
    pg.wait_for_timeout(500)
    pg.screenshot(path=os.path.join(SALIDA, nombre), full_page=completa)
    print('  ', nombre)


def main():
    print('Preparando pagos de ejemplo con la API...')
    preparar_pagos()
    comprobante = os.path.join(tempfile.mkdtemp(), 'comprobante_ejemplo.png')
    comprobante_ejemplo(comprobante)
    errores = []

    with sync_playwright() as p:
        b = lanzar(p)

        print('Portal del cliente (teléfono)...')
        ctx = contexto(b, viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errores.append(str(e)))
        entrar(pg, 'cliente@conexsur.cl')
        pg.wait_for_selector('text=Próxima visita técnica')
        foto(pg, '09_portal_inicio.png')
        pg.goto(CLIENTE + '/portal/visitas')
        pg.wait_for_load_state('networkidle')
        foto(pg, '10_portal_visitas.png')
        pg.goto(CLIENTE + '/portal/visitas/nueva')
        pg.wait_for_selector('text=¿Qué necesitas?')
        pg.fill('textarea', 'No tengo internet desde ayer en la tarde')
        foto(pg, '11_agendar_paso1.png')
        pg.get_by_role('button', name='Continuar').click()
        pg.wait_for_selector('[role=radiogroup][aria-label=Hora] button')
        foto(pg, '12_agendar_paso2.png')
        pg.goto(CLIENTE + '/portal/pagos')
        pg.wait_for_selector('text=Pagar por transferencia')
        foto(pg, '13_portal_pagos.png')
        pg.get_by_role('button', name='Pagar por transferencia').click()
        pg.wait_for_selector('text=Transfiere exactamente')
        foto(pg, '14_pagar_transferencia_cuenta.png')
        pg.get_by_label('Banco desde el que transferiste').fill('Banco de ejemplo')
        pg.get_by_label('Número de operación').fill('EJ-00123456')
        pg.fill('input[type=date]', HOY.isoformat())
        pg.set_input_files('input[type=file]', comprobante)
        pg.wait_for_timeout(600)
        pg.get_by_role('button', name='Enviar comprobante').scroll_into_view_if_needed()
        foto(pg, '15_pagar_transferencia_formulario.png')
        pg.get_by_role('button', name='Enviar comprobante').click()
        pg.wait_for_selector('text=En revisión')
        pg.wait_for_timeout(600)
        foto(pg, '16_portal_pagos_en_revision.png')
        ctx.close()

        print('Agenda del técnico (teléfono)...')
        ctx = contexto(b, viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errores.append(str(e)))
        entrar(pg, 'tecnico@conexsur.cl')
        pg.wait_for_selector('text=Mi agenda')
        foto(pg, '17_tecnico_agenda.png')
        ctx.close()

        print('Administración (escritorio)...')
        ctx = contexto(b, viewport={'width': 1440, 'height': 860})
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errores.append(str(e)))
        pg.goto(CLIENTE + '/login')
        pg.wait_for_load_state('networkidle')
        foto(pg, '01_login.png')
        entrar(pg, 'admin@conexsur.cl')
        pg.wait_for_selector('text=Próximas visitas')
        foto(pg, '02_resumen.png')
        pg.goto(CLIENTE + '/admin/clientes')
        pg.wait_for_selector('table')
        foto(pg, '03_clientes.png')
        pg.locator('tbody tr', has_text='Camila').first.click()
        pg.wait_for_selector('text=Plan contratado')
        pg.wait_for_load_state('networkidle')
        foto(pg, '04_ficha_cliente.png', completa=True)
        pg.goto(CLIENTE + '/admin/calendario')
        pg.wait_for_selector('text=Por confirmar')
        foto(pg, '05_calendario.png')
        pg.locator('aside[aria-label="Solicitudes por confirmar"] button').first.click()
        pg.wait_for_selector('text=Confirmar visita')
        foto(pg, '06_confirmar_visita.png')
        pg.goto(CLIENTE + '/admin/pagos')
        pg.wait_for_selector('table')
        foto(pg, '07_pagos_admin.png')
        pg.locator('tbody tr').first.click()
        pg.wait_for_selector('text=Comprobante')
        pg.wait_for_load_state('networkidle')
        pg.set_viewport_size({'width': 1440, 'height': 1100})  # más alto, para que se vean las acciones del panel
        foto(pg, '08_detalle_pago.png')
        ctx.close()
        b.close()

    print('Errores de JavaScript durante el recorrido:', errores or 'ninguno')
    print('Capturas escritas en', SALIDA)


if __name__ == '__main__':
    main()
