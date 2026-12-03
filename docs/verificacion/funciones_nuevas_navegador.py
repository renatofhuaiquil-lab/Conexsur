"""Prueba de las funciones agregadas el 2 de diciembre, con un navegador real (Chrome controlado por Playwright).

Recorre de punta a punta, con los tres roles de demostración:
  * Cliente: arma un pedido en la tienda (con promoción), lo ve en «Mis pedidos» y cancela una visita.
  * Administrador: confirma, despacha y entrega el pedido; crea, edita y oculta un producto del catálogo; ve el indicador de
    pedidos en el resumen.
  * Técnico: registra como realizada una visita ya iniciada, con su nota; el cliente ve la nota en su portal.

ATENCIÓN: esta prueba SÍ modifica datos (crea un pedido, un producto y una visita, y cancela y cierra visitas). Ejecútala
sobre la base de demostración recién cargada (cd server && npm run semilla -- --limpiar), no sobre datos reales.

Requisitos: PostgreSQL con la semilla, API y cliente en marcha (como en humo_pantallas.py), `pip install playwright`,
Google Chrome y `psql` (solo para dejar lista una visita del técnico que ya comenzó).
Variables opcionales: BASE (http://localhost:5173), CHROME, DATABASE_URL (por defecto la base de desarrollo local),
CAPTURAS (carpeta donde guardar las capturas; si no se indica, no se guardan).
Uso: python3 docs/verificacion/funciones_nuevas_navegador.py
"""

import os
import re
import subprocess
import sys
from datetime import date, datetime, timedelta

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:5173')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
DB = os.environ.get('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/conexsur')
CAPTURAS = os.environ.get('CAPTURAS')
CLAVE = 'Demo1234!'
resultados = []
print(f'FUNCIONES NUEVAS EN NAVEGADOR | {datetime.now():%Y-%m-%d %H:%M} | {BASE}')


def sql(consulta):
    r = subprocess.run(['psql', DB, '-Atc', consulta], capture_output=True, text=True, check=True)
    return r.stdout.strip()


def paso(nombre, funcion):
    try:
        funcion()
        resultados.append((nombre, True))
        print('OK     ' + nombre)
    except Exception as e:  # noqa: BLE001 - se informa cualquier falla de la comprobación
        resultados.append((nombre, False))
        print('FALLA  ' + nombre + ' - ' + ((str(e).splitlines() or [''])[0] or type(e).__name__)[:220])


def foto(pag, nombre):
    if CAPTURAS:
        os.makedirs(CAPTURAS, exist_ok=True)
        pag.wait_for_timeout(700)  # deja terminar la animación de los paneles laterales
        pag.screenshot(path=os.path.join(CAPTURAS, nombre))


def entrar(nav, correo, ancho, alto):
    ctx = nav.new_context(viewport={'width': ancho, 'height': alto})
    pag = ctx.new_page()
    errores = []
    pag.on('pageerror', lambda x: errores.append(str(x)))
    pag.on('console', lambda m: errores.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pag.goto(BASE + '/login')
    pag.get_by_label('Correo').fill(correo)
    pag.get_by_label('Clave', exact=True).fill(CLAVE)
    pag.get_by_role('button', name='Ingresar').click()
    pag.wait_for_url(re.compile(r'/(admin|portal|tecnico)'))
    return ctx, pag, errores


estado = {}

with sync_playwright() as p:
    nav = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx_c, cli, err_c = entrar(nav, 'cliente@conexsur.cl', 390, 844)
    ctx_a, adm, err_a = entrar(nav, 'admin@conexsur.cl', 1280, 900)
    ctx_t, tec, err_t = entrar(nav, 'tecnico@conexsur.cl', 390, 844)

    # ---------------- Cliente: tienda y pedido ----------------
    def tienda():
        cli.goto(BASE + '/portal/tienda')
        expect(cli.get_by_role('heading', name='Planes y servicios')).to_be_visible()
        expect(cli.get_by_role('heading', name='Equipos')).to_be_visible()
        expect(cli.get_by_text('Promoción de diciembre').first).to_be_visible()
        foto(cli, '18_portal_tienda.png')

    paso('cliente: la tienda muestra planes, servicios y equipos con su promoción', tienda)

    def armar_pedido():
        cli.get_by_role('button', name='Agregar Router Wi-Fi 6 doble banda al pedido').click()
        cli.get_by_role('group', name='Cantidad de Router Wi-Fi 6 doble banda').get_by_label('Agregar una unidad').click()
        cli.get_by_role('button', name='Agregar Cable de red Cat6 (15 m) al pedido').click()
        resumen = cli.get_by_role('region', name='Tu pedido')
        expect(resumen).to_contain_text('2 × Router Wi-Fi 6 doble banda')
        expect(resumen).to_contain_text('$76.970')  # 2 × 34.990 (promoción) + 6.990
        resumen.get_by_label('Comentario (opcional)').fill('Prefiero la entrega por la tarde.')
        foto(cli, '19_portal_tienda_pedido.png')
        resumen.get_by_role('button', name='Enviar pedido').click()
        aviso = cli.get_by_role('status').filter(has_text='enviado')
        expect(aviso).to_be_visible()
        estado['pedido'] = re.search(r'PD-\d{5}', aviso.inner_text()).group(0)

    paso('cliente: arma un pedido con promoción y lo envía (total $76.970)', armar_pedido)

    def mis_pedidos():
        cli.goto(BASE + '/portal/pedidos')
        tarjeta = cli.locator('li').filter(has_text=estado['pedido'])
        expect(tarjeta).to_contain_text('Solicitado')
        expect(tarjeta).to_contain_text('2 × Router Wi-Fi 6 doble banda')
        foto(cli, '20_portal_mis_pedidos.png')

    paso('cliente: el pedido aparece en «Mis pedidos» como Solicitado', mis_pedidos)

    # ---------------- Administrador: atiende el pedido ----------------
    def abrir_pedido(pestana):
        adm.goto(BASE + '/admin/pedidos')
        adm.get_by_role('tab', name=pestana).click()
        adm.get_by_role('button', name=estado['pedido']).click()
        expect(adm.get_by_role('dialog')).to_be_visible()

    def confirmar():
        abrir_pedido('Nuevos')
        foto(adm, '21_admin_pedido_detalle.png')
        adm.get_by_label('Mensaje para el cliente (opcional)').fill('Lo entregamos el viernes por la tarde.')
        adm.get_by_role('button', name='Confirmar pedido').click()
        expect(adm.get_by_role('status')).to_contain_text(f'Pedido {estado["pedido"]}: confirmado')

    paso('administrador: confirma el pedido con un mensaje para el cliente', confirmar)

    def despachar():
        abrir_pedido('Confirmados')
        adm.get_by_role('button', name='Marcar en camino').click()
        expect(adm.get_by_role('status')).to_contain_text('en camino')

    paso('administrador: lo marca en camino', despachar)

    def entregar():
        abrir_pedido('En camino')
        adm.get_by_role('button', name='Marcar como entregado').click()
        expect(adm.get_by_role('status')).to_contain_text('entregado')
        adm.get_by_role('tab', name='Entregados').click()
        expect(adm.get_by_role('button', name=estado['pedido'])).to_be_visible()
        foto(adm, '22_admin_pedidos.png')

    paso('administrador: lo marca como entregado y aparece en «Entregados»', entregar)

    def cliente_ve_entregado():
        cli.goto(BASE + '/portal/pedidos')
        tarjeta = cli.locator('li').filter(has_text=estado['pedido'])
        expect(tarjeta).to_contain_text('Entregado')
        expect(tarjeta).to_contain_text('Mensaje de CONEXSUR: Lo entregamos el viernes por la tarde.')

    paso('cliente: ve el pedido Entregado y el mensaje del administrador', cliente_ve_entregado)

    # ---------------- Administrador: catálogo ----------------
    def crear_producto():
        adm.goto(BASE + '/admin/catalogo')
        expect(adm.get_by_role('button', name='Router Wi-Fi 6 doble banda')).to_be_visible()
        foto(adm, '23_admin_catalogo.png')
        adm.get_by_role('button', name='Nuevo producto').click()
        adm.get_by_label('Nombre').fill('Switch de 5 puertos')
        adm.get_by_label('Descripción').fill('Ideal para conectar varios equipos por cable.')
        adm.get_by_label('Precio normal (CLP)').fill('15990')
        adm.get_by_label('Tiene promoción').check()
        adm.get_by_label('Precio de promoción (CLP)').fill('12990')
        adm.get_by_label('Texto de la promoción').fill('Oferta de verano')
        adm.get_by_role('button', name='Crear producto').click()
        expect(adm.get_by_role('status')).to_contain_text('Producto creado.')
        expect(adm.get_by_role('button', name='Switch de 5 puertos')).to_be_visible()

    paso('administrador: crea un producto con promoción en el catálogo', crear_producto)

    def promocion_invalida():
        adm.get_by_role('button', name='Nuevo producto').click()
        adm.get_by_label('Nombre').fill('Producto con promoción inválida')
        adm.get_by_label('Descripción').fill('La promoción cuesta más que el precio normal.')
        adm.get_by_label('Precio normal (CLP)').fill('10000')
        adm.get_by_label('Tiene promoción').check()
        adm.get_by_label('Precio de promoción (CLP)').fill('20000')
        adm.get_by_label('Texto de la promoción').fill('Promoción inválida')
        adm.get_by_role('button', name='Crear producto').click()
        expect(adm.get_by_role('dialog')).to_contain_text('La promoción necesita un precio menor que el normal')
        adm.get_by_role('button', name='Cerrar', exact=True).click()

    paso('administrador: una promoción más cara que el precio normal se rechaza con un mensaje', promocion_invalida)

    def ocultar_producto():
        adm.get_by_role('button', name='Switch de 5 puertos').click()
        adm.get_by_label('Visible en la tienda').uncheck()
        adm.get_by_role('button', name='Guardar cambios').click()
        expect(adm.get_by_role('status')).to_contain_text('Producto actualizado.')
        expect(adm.locator('tr').filter(has_text='Switch de 5 puertos')).to_contain_text('Oculto')

    paso('administrador: oculta el producto', ocultar_producto)

    def tienda_sin_oculto():
        cli.goto(BASE + '/portal/tienda')
        expect(cli.get_by_role('heading', name='Equipos')).to_be_visible()
        assert cli.get_by_text('Switch de 5 puertos').count() == 0

    paso('cliente: el producto oculto ya no aparece en la tienda', tienda_sin_oculto)

    def resumen():
        adm.goto(BASE + '/admin')
        expect(adm.get_by_text('nuevos por atender')).to_be_visible()
        foto(adm, '24_admin_resumen.png')

    paso('administrador: el resumen muestra el indicador de pedidos', resumen)

    # ---------------- Cliente: cancelar una visita ----------------
    def cancelar_visita():
        d = date.today() + timedelta(days=14)
        while d.weekday() == 6:
            d += timedelta(days=1)
        r = ctx_c.request.post(BASE + '/api/visitas', data={'tipo': 'soporte', 'motivo': 'Internet lento por las noches', 'fecha': d.isoformat(), 'hora': '10:00'})
        assert r.status == 201, r.status
        codigo = r.json()['visita']['codigo']
        cli.goto(BASE + '/portal/visitas')
        tarjeta = cli.locator('li').filter(has_text=codigo)
        expect(tarjeta).to_contain_text('Pendiente')
        foto(cli, '25_portal_visitas_cancelar.png')
        tarjeta.get_by_role('button', name='Cancelar visita').click()
        tarjeta.get_by_role('button', name='Sí, cancelar').click()
        expect(cli.locator('li').filter(has_text=codigo)).to_have_count(0)

    paso('cliente: solicita una visita y la cancela; deja de aparecer en su lista', cancelar_visita)

    # ---------------- Técnico: registra la visita realizada ----------------
    def tecnico_realiza():
        tecnico_id = sql("SELECT id FROM usuarios WHERE correo = 'tecnico@conexsur.cl'")
        cliente_id = sql("SELECT id FROM clientes WHERE nombre = 'Camila Rojas'")
        codigo = sql(
            f"""INSERT INTO visitas (cliente_id, tecnico_id, tipo, motivo, inicio, fin, estado)
                VALUES ('{cliente_id}', '{tecnico_id}', 'soporte', 'Sin señal desde ayer', now() - interval '90 minutes', now() - interval '30 minutes', 'confirmada')
                RETURNING 'VT-' || lpad(numero::text, 5, '0')"""
        ).splitlines()[0]
        estado['visita'] = codigo
        tec.goto(BASE + '/tecnico')
        tec.locator(f'button[title^="{codigo}"]').click()
        expect(tec.get_by_role('dialog')).to_contain_text('Cierre de la visita')
        boton = tec.get_by_role('button', name='Marcar como realizada')
        expect(boton).to_be_disabled()  # sin nota no se puede enviar
        tec.get_by_label('Nota del trabajo realizado').fill('Se reemplazó el conector y se verificó la señal.')
        foto(tec, '26_tecnico_cierre_visita.png')
        boton.click()
        expect(tec.get_by_role('dialog')).to_have_count(0)
        tec.locator(f'button[title^="{codigo}"]').click()
        expect(tec.get_by_role('dialog')).to_contain_text('Nota del técnico')
        expect(tec.get_by_role('dialog')).to_contain_text('Realizada')

    paso('técnico: registra una visita ya iniciada como realizada, con su nota', tecnico_realiza)

    def cliente_ve_nota():
        cli.goto(BASE + '/portal/visitas')
        expect(cli.locator('li').filter(has_text=estado['visita'])).to_contain_text('Nota del técnico: Se reemplazó el conector')

    paso('cliente: ve la nota del técnico en su visita realizada', cliente_ve_nota)

    def tecnico_futura():
        tecnico_id = sql("SELECT id FROM usuarios WHERE correo = 'tecnico@conexsur.cl'")
        cliente_id = sql("SELECT id FROM clientes WHERE nombre = 'Camila Rojas'")
        codigo = sql(
            f"""INSERT INTO visitas (cliente_id, tecnico_id, tipo, motivo, inicio, fin, estado)
                VALUES ('{cliente_id}', '{tecnico_id}', 'mantencion', 'Mantención preventiva', now() + interval '3 hours', now() + interval '4 hours', 'confirmada')
                RETURNING 'VT-' || lpad(numero::text, 5, '0')"""
        ).splitlines()[0]
        tec.goto(BASE + '/tecnico')
        tec.locator(f'button[title^="{codigo}"]').click()
        expect(tec.get_by_role('dialog')).to_contain_text('Podrás registrarla como realizada desde las')
        tec.get_by_role('button', name='Cerrar', exact=True).click()

    paso('técnico: una visita que aún no comienza no se puede registrar (muestra desde qué hora)', tecnico_futura)

    # ---------------- Errores de consola ----------------
    for rol, errores in (('cliente', err_c), ('administrador', err_a), ('técnico', err_t)):
        paso(f'{rol}: sin errores de consola de la aplicación durante el recorrido', lambda e=errores: (_ for _ in ()).throw(AssertionError('; '.join(e)[:200])) if e else None)

    nav.close()

fallas = [r for r in resultados if not r[1]]
print(f'\n{len(resultados) - len(fallas)} de {len(resultados)} comprobaciones correctas')
sys.exit(1 if fallas else 0)
