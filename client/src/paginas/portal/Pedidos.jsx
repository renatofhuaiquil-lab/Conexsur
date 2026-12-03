// Pedidos del cliente: estado de cada pedido y cancelación mientras no haya sido confirmado.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Package } from 'lucide-react';
import { api } from '../../api/cliente.js';
import { useCarga } from '../../hooks/useCarga.js';
import { ESTADOS_PEDIDO } from '../../lib/etiquetas.js';
import { mensajeError } from '../../lib/errores.js';
import { fechaHora, peso } from '../../lib/fechas.js';
import { Boton, Cargando, ErrorCaja, Insignia, Vacio } from '../../componentes/ui.jsx';

const FECHA_ESTADO = {
  solicitado: ['creadoEn', 'Enviado'],
  confirmado: ['confirmadoEn', 'Confirmado'],
  despachado: ['despachadoEn', 'En camino desde'],
  entregado: ['entregadoEn', 'Entregado'],
  cancelado: ['canceladoEn', 'Cancelado'],
};

function Pedido({ p, onCambio }) {
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const estado = ESTADOS_PEDIDO[p.estado];
  const [campo, texto] = FECHA_ESTADO[p.estado];

  async function cancelar() {
    setError('');
    setEnviando(true);
    try {
      await api.patch(`/pedidos/${p.id}/cancelar`);
      onCambio();
    } catch (e) {
      setError(mensajeError(e));
      setConfirmando(false);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <li className="rounded-2xl border border-niebla-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-base font-semibold cifras">{p.codigo}</p>
          <p className="text-xs text-pizarra-500">
            {texto} {fechaHora(p[campo])}
          </p>
        </div>
        <Insignia tono={estado.tono}>{estado.texto}</Insignia>
      </div>
      <ul className="mt-3 space-y-1 text-sm">
        {p.items.map((i) => (
          <li key={i.productoId} className="flex justify-between gap-3">
            <span>
              {i.cantidad} × {i.nombre}
            </span>
            <span className="cifras text-pizarra-700">{peso(i.precioUnitarioClp * i.cantidad)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t border-niebla-100 pt-2 text-sm font-semibold">
        <span>Total</span>
        <span className="cifras">{peso(p.totalClp)}</span>
      </p>
      <p className="mt-2 text-xs text-pizarra-500">Entrega en {p.direccionEntrega}</p>
      {p.notaAdmin && (
        <p className="mt-3 rounded-lg bg-niebla-50 px-3 py-2 text-sm">
          <span className="font-semibold">Mensaje de CONEXSUR: </span>
          {p.notaAdmin}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
          {error}
        </p>
      )}
      {p.estado === 'solicitado' &&
        (confirmando ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm">¿Cancelar este pedido?</span>
            <Boton variante="peligro" cargando={enviando} onClick={cancelar}>
              Sí, cancelar
            </Boton>
            <Boton variante="fantasma" onClick={() => setConfirmando(false)}>
              Volver
            </Boton>
          </div>
        ) : (
          <Boton variante="borde" className="mt-3" onClick={() => setConfirmando(true)}>
            Cancelar pedido
          </Boton>
        ))}
    </li>
  );
}

export default function MisPedidos() {
  const { datos, cargando, error, recargar } = useCarga(() => api.get('/pedidos/mios'));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link to="/portal/tienda" aria-label="Volver a la tienda" className="-ml-2 rounded-md p-2 text-pizarra-500 hover:bg-niebla-100">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="font-display text-2xl font-bold">Mis pedidos</h1>
      </div>
      {cargando ? (
        <Cargando />
      ) : error ? (
        <ErrorCaja mensaje={error} reintentar={recargar} />
      ) : datos.pedidos.length === 0 ? (
        <div className="rounded-2xl border border-niebla-200 bg-white">
          <Vacio icono={Package} titulo="Aún no tienes pedidos" texto="Pide un equipo o un servicio desde la tienda.">
            <Link
              to="/portal/tienda"
              className="inline-flex min-h-10 items-center rounded-lg bg-lago-600 px-4 text-sm font-semibold text-white hover:bg-lago-700"
            >
              Ir a la tienda
            </Link>
          </Vacio>
        </div>
      ) : (
        <ul className="space-y-3">
          {datos.pedidos.map((p) => (
            <Pedido key={p.id} p={p} onCambio={recargar} />
          ))}
        </ul>
      )}
    </div>
  );
}
