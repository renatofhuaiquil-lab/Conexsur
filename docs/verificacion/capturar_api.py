"""Captura respuestas reales de la API para los ejemplos de docs/API.md.

Recorre un flujo completo con los datos de demostración (inicio de sesión de los tres roles, clientes, visitas,
boletas, transferencia con comprobante, efectivo, aprobación, rechazo, anulación y fraude) y guarda cada petición
y su respuesta en ejemplos_api.json. La cookie de sesión se reemplaza por <JWT>.

Uso (desde la raíz del repositorio):
  1. cd server && npm run semilla -- --limpiar          # deja la base de desarrollo con los datos de demostración
  2. npm run dev                                        # API en http://localhost:3000
  3. python3 docs/verificacion/capturar_api.py          # requiere Python 3 y Pillow (pip install pillow)

ATENCIÓN: el paso 1 borra los datos de la base de desarrollo. No ejecutar contra una base con datos reales.
Variables opcionales: API_BASE (por defecto http://localhost:3000/api) y ORIGEN_CLIENTE (http://localhost:5173).
"""
import datetime
import http.cookiejar
import io
import json
import os
import re
import urllib.error
import urllib.request

from PIL import Image

BASE = os.environ.get('API_BASE', 'http://localhost:3000/api')
ORIGEN = os.environ.get('ORIGEN_CLIENTE', 'http://localhost:5173')
AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = {}


class Sesion:
    def __init__(self, nombre):
        self.nombre = nombre
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def llamar(self, clave, metodo, ruta, cuerpo=None, crudo=None, tipo=None, guardar=True, recorte=2):
        url = BASE + ruta
        datos = None
        cab = {'Origin': ORIGEN}
        if cuerpo is not None:
            datos = json.dumps(cuerpo).encode()
            cab['Content-Type'] = 'application/json'
        if crudo is not None:
            datos = crudo
            cab['Content-Type'] = tipo
        req = urllib.request.Request(url, data=datos, method=metodo, headers=cab)
        try:
            r = self.op.open(req)
            estado, cab_r, raw = r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            estado, cab_r, raw = e.code, dict(e.headers), e.read()
        ct = cab_r.get('Content-Type', '')
        if 'json' in ct:
            cuerpo_r = json.loads(raw) if raw else None
        else:
            cuerpo_r = f'<{len(raw)} bytes, {ct}>'
        if guardar:
            SALIDA[clave] = {'metodo': metodo, 'ruta': ruta, 'rol': self.nombre, 'peticion': cuerpo if cuerpo is not None else (f'<archivo {tipo}, {len(crudo)} bytes>' if crudo is not None else None),
                              'estado': estado, 'respuesta': cuerpo_r, 'cabeceras': {k: re.sub(r'sesion=[A-Za-z0-9._-]{20,}', 'sesion=<JWT>', v) for k, v in cab_r.items() if k.lower() in ('cache-control', 'content-type', 'set-cookie', 'content-disposition', 'retry-after', 'ratelimit-limit')}}
        return estado, cuerpo_r


def png(color):
    b = io.BytesIO()
    Image.new('RGB', (64, 40), color).save(b, 'PNG')
    return b.getvalue()


publico, admin, tec, tec2, cli = Sesion('Público'), Sesion('Administrador'), Sesion('Técnico'), Sesion('Técnico 2'), Sesion('Cliente')
publico.llamar('salud', 'GET', '/salud')
publico.llamar('login_error', 'POST', '/auth/login', {'correo': 'admin@conexsur.cl', 'clave': 'incorrecta'})
for s, correo in ((admin, 'admin@conexsur.cl'), (tec, 'tecnico@conexsur.cl'), (tec2, 'tecnico2@conexsur.cl'), (cli, 'cliente@conexsur.cl')):
    st, _ = s.llamar('login_' + s.nombre, 'POST', '/auth/login', {'correo': correo, 'clave': 'Demo1234!'})
    assert st == 200, (correo, st)
SALIDA['login'] = SALIDA.pop('login_Administrador')
for k in ('login_Técnico', 'login_Técnico 2', 'login_Cliente'):
    SALIDA.pop(k, None)
admin.llamar('me', 'GET', '/auth/me')
admin.llamar('planes', 'GET', '/planes')
admin.llamar('clientes_lista', 'GET', '/clientes?pagina=1&porPagina=2')
# RUT válido nuevo
def dv(c):
    s, m = 0, 2
    for d in reversed(str(c)):
        s += int(d) * m; m = 2 if m == 7 else m + 1
    r = 11 - (s % 11)
    return 'K' if r == 10 else '0' if r == 11 else str(r)
cuerpo_rut = 20111222
rut_nuevo = f'{cuerpo_rut}-{dv(cuerpo_rut)}'
plan_id = SALIDA['planes']['respuesta']['planes'][0]['id'] if isinstance(SALIDA['planes']['respuesta'], dict) else SALIDA['planes']['respuesta'][0]['id']
st, nuevo = admin.llamar('clientes_crear', 'POST', '/clientes', {'rut': rut_nuevo, 'nombre': 'Marta Soto Pino', 'telefono': '+56 9 5555 1234', 'correo': 'marta@correo.cl', 'direccion': 'Av. Costanera 100', 'comuna': 'Puerto Varas', 'planId': plan_id})
admin.llamar('clientes_crear_duplicado', 'POST', '/clientes', {'rut': rut_nuevo, 'nombre': 'Marta Soto Pino', 'direccion': 'Av. Costanera 100', 'comuna': 'Puerto Varas'})
admin.llamar('clientes_crear_invalido', 'POST', '/clientes', {'rut': '11.111.111-2', 'nombre': 'X', 'direccion': 'Av', 'comuna': 'P'})
cid = (nuevo.get('cliente') or nuevo).get('id')
admin.llamar('clientes_ficha', 'GET', f'/clientes/{cid}')
admin.llamar('clientes_estado', 'PATCH', f'/clientes/{cid}/estado', {'estado': 'cortado'})
admin.llamar('clientes_estado2', 'PATCH', f'/clientes/{cid}/estado', {'estado': 'activo'}, guardar=False)
admin.llamar('tecnicos', 'GET', '/tecnicos')

# Visitas: primer día hábil (lun-sáb) a partir de mañana
hoy = datetime.date.today()
d = hoy + datetime.timedelta(days=1)
while d.weekday() == 6: d += datetime.timedelta(days=1)
fecha = d.isoformat()
cli.llamar('visitas_disp', 'GET', f'/visitas/disponibilidad?fecha={fecha}')
st, v = cli.llamar('visitas_solicitar', 'POST', '/visitas', {'tipo': 'soporte', 'motivo': 'Internet lento por las tardes', 'fecha': fecha, 'hora': '10:00'})
cli.llamar('visitas_solicitar_ocupada', 'POST', '/visitas', {'tipo': 'soporte', 'motivo': 'Segundo intento misma hora', 'fecha': fecha, 'hora': '10:00'}, guardar=True)
cli.llamar('visitas_mias', 'GET', '/visitas/mias')
lunes = d - datetime.timedelta(days=d.weekday())
admin.llamar('visitas_semana', 'GET', f'/visitas?desde={lunes.isoformat()}&hasta={(lunes + datetime.timedelta(days=5)).isoformat()}')
admin.llamar('visitas_pendientes', 'GET', '/visitas/pendientes')
vid = (v.get('visita') or v).get('id')
tecs = SALIDA['tecnicos']['respuesta']
tecs = tecs.get('tecnicos', tecs) if isinstance(tecs, dict) else tecs
tid = tecs[0]['id']
admin.llamar('visitas_confirmar', 'PATCH', f'/visitas/{vid}/confirmar', {'tecnicoId': tid})
tec.llamar('visitas_tecnico', 'GET', f'/visitas?desde={lunes.isoformat()}&hasta={(lunes + datetime.timedelta(days=5)).isoformat()}')
cli.llamar('portal_inicio', 'GET', '/portal/inicio')
cli.llamar('portal_boletas', 'GET', '/portal/boletas')
admin.llamar('resumen', 'GET', '/resumen')

# Boletas y pagos
admin.llamar('boletas_generar', 'POST', '/boletas/generar', {'periodo': hoy.strftime('%Y-%m')})
admin.llamar('boletas_generar_repetida', 'POST', '/boletas/generar', {'periodo': hoy.strftime('%Y-%m')})

def ident(x, *claves):
    """Busca un id en la respuesta (por claves anidadas o directo)."""
    for k in claves:
        if isinstance(x, dict) and k in x:
            x = x[k]
    return x['id'] if isinstance(x, dict) and 'id' in x else x

portal = SALIDA['portal_inicio']['respuesta']
boleta_cam = portal['boletaPendiente']['id']
monto = portal['boletaPendiente']['montoClp']
cli_cam = portal['cliente']['id']

cli.llamar('pagos_instrucciones', 'GET', '/pagos/instrucciones')
st, c1 = cli.llamar('comprobante_subir', 'POST', '/pagos/comprobantes', crudo=png((200, 220, 255)), tipo='image/png')
cli.llamar('comprobante_tipo_invalido', 'POST', '/pagos/comprobantes', crudo=b'hola', tipo='text/plain')
cli.llamar('comprobante_firma_falsa', 'POST', '/pagos/comprobantes', crudo=b'esto no es un PNG', tipo='image/png')
c1id = ident(c1, 'comprobante')
hoy_iso = hoy.isoformat()
cli.llamar('transferencia_monto_incorrecto', 'POST', '/pagos/transferencia', {'boletaIds': [boleta_cam], 'montoClp': monto - 1000, 'nroOperacion': 'ab123456', 'bancoOrigen': 'Banco Estado', 'fechaPago': hoy_iso, 'comprobanteId': c1id})
st, t1 = cli.llamar('transferencia', 'POST', '/pagos/transferencia', {'boletaIds': [boleta_cam], 'montoClp': monto, 'nroOperacion': 'ab123456', 'bancoOrigen': 'Banco Estado', 'fechaPago': hoy_iso, 'comprobanteId': c1id})
p1 = ident(t1, 'pago')
cli.llamar('transferencia_comprobante_reusado', 'POST', '/pagos/transferencia', {'boletaIds': [boleta_cam], 'montoClp': monto, 'nroOperacion': 'ZZ998877', 'bancoOrigen': 'Banco Estado', 'fechaPago': hoy_iso, 'comprobanteId': c1id})
cli.llamar('pagos_mios', 'GET', '/pagos/mios')
admin.llamar('pagos_lista', 'GET', '/pagos?estado=en_revision&pagina=1&porPagina=2')
admin.llamar('pagos_detalle', 'GET', f'/pagos/{p1}')
admin.llamar('pagos_comprobante', 'GET', f'/pagos/{p1}/comprobante')
admin.llamar('pagos_rechazar_sin_motivo', 'POST', f'/pagos/{p1}/rechazar', {})
admin.llamar('pagos_rechazar', 'POST', f'/pagos/{p1}/rechazar', {'motivo': 'El monto del comprobante no coincide con la cartola'})
admin.llamar('pagos_aprobar_ya_rechazado', 'POST', f'/pagos/{p1}/aprobar', {}, guardar=True)
# segundo intento y aprobación
st, c2 = cli.llamar('c2', 'POST', '/pagos/comprobantes', crudo=png((255, 230, 200)), tipo='image/png', guardar=False)
st, t2 = cli.llamar('t2', 'POST', '/pagos/transferencia', {'boletaIds': [boleta_cam], 'montoClp': monto, 'nroOperacion': 'AB654321', 'bancoOrigen': 'Banco Estado', 'fechaPago': hoy_iso, 'comprobanteId': ident(c2, 'comprobante')}, guardar=False)
p2 = ident(t2, 'pago')
admin.llamar('pagos_aprobar', 'POST', f'/pagos/{p2}/aprobar', {})
cli.llamar('portal_boletas_pagada', 'GET', '/portal/boletas', guardar=False)

# Efectivo: técnico (queda por rendir) y administrador (aprobado)
adm_clientes = admin.llamar('c_lista', 'GET', '/clientes?pagina=1&porPagina=20', guardar=False)[1]
lista = adm_clientes['clientes']
otros = [c for c in lista if c['id'] != cli_cam and c.get('estadoServicio', c.get('estado')) == 'activo']
cli_a, cli_b = otros[0], otros[1]
bol_a = admin.llamar('boletas_cliente', 'GET', f'/boletas?clienteId={cli_a["id"]}')
bol_list = bol_a[1]['boletas'] if isinstance(bol_a[1], dict) else bol_a[1]
b_a = bol_list[0]
tec.llamar('efectivo_tecnico', 'POST', '/pagos/efectivo', {'clienteId': cli_a['id'], 'boletaIds': [b_a['id']], 'montoClp': b_a['montoClp'], 'folioRecibo': 'r-0001', 'fechaPago': hoy_iso})
lista_pr = admin.llamar('pagos_por_rendir', 'GET', '/pagos?estado=por_rendir', guardar=False)[1]
p_pr = lista_pr['pagos'][0]['id']
admin.llamar('pagos_aprobar_por_rendir', 'POST', f'/pagos/{p_pr}/aprobar', {}, guardar=False)
b_b = admin.llamar('boletas_b', 'GET', f'/boletas?clienteId={cli_b["id"]}', guardar=False)[1]['boletas'][0]
st, e2 = admin.llamar('efectivo_admin', 'POST', '/pagos/efectivo', {'clienteId': cli_b['id'], 'boletaIds': [b_b['id']], 'montoClp': b_b['montoClp'], 'folioRecibo': 'R-0002'})
pe2 = ident(e2, 'pago')
admin.llamar('pagos_anular', 'POST', f'/pagos/{pe2}/anular', {'motivo': 'El recibo se emitió por un monto equivocado'})

# Fraude: segunda boleta de Camila (mes siguiente)
admin.llamar('boletas_generar_siguiente', 'POST', '/boletas/generar', {'periodo': (hoy.replace(day=1) + datetime.timedelta(days=32)).strftime('%Y-%m')}, guardar=False)
b_cam = cli.llamar('portal_boletas2', 'GET', '/portal/boletas', guardar=False)[1]
pend = [b for b in b_cam['boletas'] if b.get('estado') != 'pagada']
b_f = pend[0]
st, c3 = cli.llamar('c3', 'POST', '/pagos/comprobantes', crudo=png((220, 255, 220)), tipo='image/png', guardar=False)
st, t3 = cli.llamar('t3', 'POST', '/pagos/transferencia', {'boletaIds': [b_f['id']], 'montoClp': b_f['montoClp'], 'nroOperacion': 'FR000111', 'bancoOrigen': 'Banco de Chile', 'fechaPago': hoy_iso, 'comprobanteId': ident(c3, 'comprobante')}, guardar=False)
p3 = ident(t3, 'pago')
admin.llamar('pagos_fraude', 'POST', f'/pagos/{p3}/fraude', {'motivo': 'El comprobante no aparece en la cartola del banco'})
cli.llamar('portal_inicio_cortado', 'GET', '/portal/inicio')
cli.llamar('auth_me_cliente', 'GET', '/auth/me', guardar=False)
cli.llamar('forbidden_cliente', 'GET', '/clientes')
publico.llamar('sin_sesion', 'GET', '/clientes')
cli.llamar('pagos_otro_rol_forbidden', 'POST', '/pagos/efectivo', {'clienteId': cli_a['id'], 'boletaIds': [b_a['id']], 'montoClp': 1000, 'folioRecibo': 'X1'}, guardar=False)
admin.llamar('ruta_inexistente', 'GET', '/no-existe')

# M-01 y M-02: cierre y cancelación de visitas
from zoneinfo import ZoneInfo
ahora_cl = datetime.datetime.now(ZoneInfo('America/Santiago')).strftime('%Y-%m-%d %H:%M')
rango = f'desde={(hoy - datetime.timedelta(days=14)).isoformat()}&hasta={(hoy + datetime.timedelta(days=14)).isoformat()}'
vis_tec = tec.llamar('vt_lista', 'GET', f'/visitas?{rango}', guardar=False)[1]['visitas']
futuras = [v for v in vis_tec if v['estado'] == 'confirmada' and f"{v['fecha']} {v['horaInicio']}" > ahora_cl]
pasadas = [v for v in vis_tec if v['estado'] == 'confirmada' and f"{v['fecha']} {v['horaInicio']}" <= ahora_cl]
if futuras:
    tec.llamar('visitas_realizar_antes', 'PATCH', f'/visitas/{futuras[0]["id"]}/realizar', {'nota': 'Se revisó el equipo y quedó funcionando.'})
if pasadas:
    # Requiere una visita confirmada que ya comenzó (la semilla deja una el jueves a las 08:00; después de esa hora cuenta como pasada).
    tec.llamar('visitas_realizar_corta', 'PATCH', f'/visitas/{pasadas[0]["id"]}/realizar', {'nota': 'ok'}, guardar=False)
    tec.llamar('visitas_realizar', 'PATCH', f'/visitas/{pasadas[0]["id"]}/realizar', {'nota': 'Se cambió el conector de la roseta y se midió la señal: queda estable.'})
    tec.llamar('visitas_realizar_repetida', 'PATCH', f'/visitas/{pasadas[0]["id"]}/realizar', {'nota': 'Segundo intento sobre la misma visita.'})
disp = cli.llamar('disp_cancelar', 'GET', f'/visitas/disponibilidad?fecha={(hoy + datetime.timedelta(days=5)).isoformat()}', guardar=False)[1]
if disp.get('cerrado'):
    disp = cli.llamar('disp_cancelar', 'GET', f'/visitas/disponibilidad?fecha={(hoy + datetime.timedelta(days=6)).isoformat()}', guardar=False)[1]
    fecha_c = (hoy + datetime.timedelta(days=6)).isoformat()
else:
    fecha_c = (hoy + datetime.timedelta(days=5)).isoformat()
hora_c = next(f['hora'] for f in disp['franjas'] if f['disponible'])
st, vc = cli.llamar('vc', 'POST', '/visitas', {'tipo': 'soporte', 'motivo': 'Prueba de cancelación del cliente', 'fecha': fecha_c, 'hora': hora_c}, guardar=False)
vid = vc['visita']['id']
cli.llamar('visitas_cancelar', 'PATCH', f'/visitas/{vid}/cancelar', {})
cli.llamar('visitas_cancelar_repetida', 'PATCH', f'/visitas/{vid}/cancelar', {})

# M-03: catálogo de productos y promociones
cli.llamar('productos_cliente', 'GET', '/productos')
admin.llamar('productos_admin', 'GET', '/productos', guardar=False)
tec.llamar('productos_tecnico', 'GET', '/productos')
admin.llamar('productos_crear_promo_invalida', 'POST', '/productos', {'nombre': 'Switch de 8 puertos', 'descripcion': 'Switch Gigabit para repartir la red por la casa.', 'tipo': 'equipo', 'precioClp': 18990, 'precioPromocionClp': 20990, 'promocionTexto': 'Pack hogar'})
st, pn = admin.llamar('productos_crear', 'POST', '/productos', {'nombre': 'Switch de 8 puertos', 'descripcion': 'Switch Gigabit para repartir la red por la casa.', 'tipo': 'equipo', 'precioClp': 18990})
prod_nuevo = pn['producto']['id']
admin.llamar('productos_editar', 'PATCH', f'/productos/{prod_nuevo}', {'precioPromocionClp': 15990, 'promocionTexto': 'Pack hogar'})
admin.llamar('productos_crear_duplicado', 'POST', '/productos', {'nombre': 'Switch de 8 puertos', 'descripcion': 'Otro producto con el mismo nombre.', 'tipo': 'equipo', 'precioClp': 19990})

# M-04: pedidos
prods = cli.llamar('prods', 'GET', '/productos', guardar=False)[1]['productos']
router = next(p for p in prods if p['nombre'].startswith('Router'))
fibra = next(p for p in prods if p['nombre'] == 'Cambio a Fibra 600')
cli.llamar('pedidos_crear_cantidad_invalida', 'POST', '/pedidos', {'items': [{'productoId': router['id'], 'cantidad': 9}]})
st, pd1 = cli.llamar('pedidos_crear', 'POST', '/pedidos', {'items': [{'productoId': router['id'], 'cantidad': 1}, {'productoId': fibra['id'], 'cantidad': 1}], 'comentario': 'Prefiero que lo traigan en la tarde.'})
ped1 = pd1['pedido']['id']
st, pd2 = cli.llamar('pedidos_crear2', 'POST', '/pedidos', {'items': [{'productoId': prod_nuevo, 'cantidad': 2}]}, guardar=False)
ped2 = pd2['pedido']['id']
cli.llamar('pedidos_mios', 'GET', '/pedidos/mios')
cli.llamar('pedidos_cancelar', 'PATCH', f'/pedidos/{ped2}/cancelar', {})
cli.llamar('pedidos_cancelar_repetido', 'PATCH', f'/pedidos/{ped2}/cancelar', {})
admin.llamar('pedidos_lista', 'GET', '/pedidos?estado=solicitado&pagina=1&porPagina=2')
admin.llamar('pedidos_estado_salto', 'PATCH', f'/pedidos/{ped1}/estado', {'estado': 'entregado'})
admin.llamar('pedidos_estado_confirmar', 'PATCH', f'/pedidos/{ped1}/estado', {'estado': 'confirmado', 'nota': 'Pedido confirmado. Te llamamos para coordinar la entrega.'})
admin.llamar('pedidos_estado_despachar', 'PATCH', f'/pedidos/{ped1}/estado', {'estado': 'despachado'}, guardar=False)
cli.llamar('pedidos_cancelar_confirmado', 'PATCH', f'/pedidos/{ped1}/cancelar', {})
admin.llamar('resumen_pedidos', 'GET', '/resumen')
cli.llamar('pedidos_admin_forbidden', 'GET', '/pedidos')

cli.llamar('logout', 'POST', '/auth/logout')
json.dump(SALIDA, open(os.path.join(AQUI, 'ejemplos_api.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
