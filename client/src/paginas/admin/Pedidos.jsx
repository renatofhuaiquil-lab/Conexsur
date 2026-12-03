// Pedidos de clientes: el administrador los confirma, despacha y marca como entregados.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MapPin, Package, PackageCheck, Phone, Truck, XCircle } from 'lucide-react';
import { api } from '../../api/cliente.js';
import { useCarga } from '../../hooks/useCarga.js';
import { ESTADOS_PEDIDO } from '../../lib/etiquetas.js';
import { mensajeError } from '../../lib/errores.js';
import { fechaHora, peso } from '../../lib/fechas.js';
import { Boton, Campo, Cargando, claseInput, ErrorCaja, Insignia, Paginador, Panel, Vacio } from '../../componentes/ui.jsx';

const PESTANAS = [
  { id: 'solicitado', texto: 'Nuevos' },
  { id: 'confirmado', texto: 'Confirmados' },
  { id: 'despachado', texto: 'En camino' },
  { id: 'entregado', texto: 'Entregados' },
  { id: 'cancelado', texto: 'Cancelados' },
  { id: '', texto: 'Todos' },
];

function Dato({ etiqueta, children }) {
  return (
    <div className="py-3 first:pt-0">
      <dt className="text-xs font-semibold text-pizarra-500">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

function DetallePedido({ pedido, onCerrar, onCambiado }) {
  const [nota, setNota] = useState(pedido.notaAdmin ?? '');
  const [cancelando, setCancelando] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const estado = ESTADOS_PEDIDO[pedido.estado];

  async function cambiar(nuevo) {
    setError('');
    setEnviando(true);
    try {
      const r = await api.patch(`/pedidos/${pedido.id}/estado`, { estado: nuevo, nota: nota.trim() || undefined });
      onCambiado(r.pedido);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  const SIGUIENTE = {
    solicitado: { estado: 'confirmado', texto: 'Confirmar pedido', icono: CheckCircle2 },
    confirmado: { estado: 'despachado', texto: 'Marcar en camino', icono: Truck },
    despachado: { estado: 'entregado', texto: 'Marcar como entregado', icono: PackageCheck },
  }[pedido.estado];

  return (
    <Panel titulo={`Pedido ${pedido.codigo}`} subtitulo={`Recibido ${fechaHora(pedido.creadoEn)}`} onCerrar={onCerrar}>
      <div className="mb-4">
        <Insignia tono={estado.tono}>{estado.texto}</Insignia>
      </div>
      <dl className="divide-y divide-niebla-200">
        <Dato etiqueta="Cliente">
          <Link to={`/admin/clientes/${pedido.clienteId}`} className="font-semibold text-lago-700 hover:underline">
            {pedido.clienteNombre}
          </Link>
          {pedido.clienteTelefono && (
            <span className="mt-1 flex items-center gap-1.5 text-pizarra-700">
              <Phone size={14} aria-hidden />
              {pedido.clienteTelefono}
            </span>
          )}
        </Dato>
        <Dato etiqueta="Entrega">
          <span className="inline-flex items-start gap-1.5">
            <MapPin size={15} className="mt-0.5 shrink-0 text-pizarra-500" aria-hidden />
            {pedido.direccionEntrega}
          </span>
        </Dato>
        <Dato etiqueta="Productos">
          <ul className="space-y-1">
            {pedido.items.map((i) => (
              <li key={i.productoId} className="flex justify-between gap-3">
                <span>
                  {i.cantidad} × {i.nombre}
                </span>
                <span className="cifras">{peso(i.precioUnitarioClp * i.cantidad)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t border-niebla-100 pt-2 font-semibold">
            <span>Total</span>
            <span className="cifras">{peso(pedido.totalClp)}</span>
          </p>
        </Dato>
        {pedido.comentario && <Dato etiqueta="Comentario del cliente">{pedido.comentario}</Dato>}
        {pedido.confirmadoEn && <Dato etiqueta="Confirmado">{fechaHora(pedido.confirmadoEn)}</Dato>}
        {pedido.despachadoEn && <Dato etiqueta="En camino desde">{fechaHora(pedido.despachadoEn)}</Dato>}
        {pedido.entregadoEn && <Dato etiqueta="Entregado">{fechaHora(pedido.entregadoEn)}</Dato>}
        {pedido.canceladoEn && <Dato etiqueta="Cancelado">{fechaHora(pedido.canceladoEn)}</Dato>}
      </dl>

      <p className="mt-4 text-xs text-pizarra-500">El pago se coordina con el cliente al despachar; el sistema no cobra productos.</p>

      {SIGUIENTE && (
        <div className="mt-4 space-y-4 rounded-lg bg-niebla-50 p-4">
          <Campo etiqueta="Mensaje para el cliente (opcional)" ayuda="Lo verá en su portal. Obligatorio si cancelas el pedido.">
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={300} className={claseInput} />
          </Campo>
          {error && (
            <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {error}
            </p>
          )}
          <Boton icono={SIGUIENTE.icono} cargando={enviando} onClick={() => cambiar(SIGUIENTE.estado)} className="w-full">
            {SIGUIENTE.texto}
          </Boton>
          {pedido.estado !== 'despachado' &&
            (cancelando ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">¿Cancelar el pedido?</span>
                <Boton variante="peligro" icono={XCircle} cargando={enviando} onClick={() => cambiar('cancelado')}>
                  Sí, cancelar pedido
                </Boton>
                <Boton variante="fantasma" onClick={() => setCancelando(false)}>
                  Volver
                </Boton>
              </div>
            ) : (
              <Boton variante="borde" className="w-full" onClick={() => setCancelando(true)}>
                Cancelar pedido
              </Boton>
            ))}
        </div>
      )}
    </Panel>
  );
}

export default function PedidosAdmin() {
  const [pestana, setPestana] = useState('solicitado');
  const [pagina, setPagina] = useState(1);
  const { datos, cargando, error, recargar } = useCarga(
    () => api.get(`/pedidos?porPagina=20&pagina=${pagina}${pestana ? `&estado=${pestana}` : ''}`),
    [pestana, pagina],
  );
  const [abierto, setAbierto] = useState(null);
  const [aviso, setAviso] = useState('');

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Pedidos</h1>
        <p className="text-sm text-pizarra-500">Equipos y servicios que piden los clientes desde su portal.</p>
      </header>
      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-coihue-50 p-4 text-sm text-coihue-600">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden />
          {aviso}
        </p>
      )}
      <section className="rounded-xl border border-niebla-200 bg-white">
        <div role="tablist" aria-label="Estado de los pedidos" className="flex gap-1 overflow-x-auto border-b border-niebla-200 px-3 pt-2">
          {PESTANAS.map((p) => (
            <button
              key={p.id || 'todos'}
              role="tab"
              aria-selected={pestana === p.id}
              onClick={() => {
                setPestana(p.id);
                setPagina(1);
              }}
              className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${pestana === p.id ? 'border-lago-600 text-lago-700' : 'border-transparent text-pizarra-500 hover:text-pizarra-900'}`}
            >
              {p.texto}
            </button>
          ))}
        </div>
        {cargando ? (
          <Cargando />
        ) : error ? (
          <ErrorCaja mensaje={error} reintentar={recargar} />
        ) : datos.pedidos.length === 0 ? (
          <Vacio
            icono={Package}
            titulo="No hay pedidos en esta lista"
            texto="Cuando un cliente pida algo desde la tienda, aparecerá aquí."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs text-pizarra-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Pedido</th>
                  <th className="px-3 py-3 font-semibold">Cliente</th>
                  <th className="px-3 py-3 font-semibold">Productos</th>
                  <th className="px-3 py-3 text-right font-semibold">Total</th>
                  <th className="px-3 py-3 font-semibold">Recibido</th>
                  <th className="px-5 py-3 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-niebla-100">
                {datos.pedidos.map((p) => (
                  <tr key={p.id} className="cursor-pointer hover:bg-niebla-50" onClick={() => setAbierto(p)}>
                    <td className="px-5 py-3">
                      <button
                        className="font-semibold text-lago-700 cifras hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAbierto(p);
                        }}
                      >
                        {p.codigo}
                      </button>
                    </td>
                    <td className="px-3 py-3">{p.clienteNombre}</td>
                    <td className="max-w-xs truncate px-3 py-3 text-pizarra-700">
                      {p.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(', ')}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold cifras">{peso(p.totalClp)}</td>
                    <td className="px-3 py-3 cifras">{fechaHora(p.creadoEn)}</td>
                    <td className="px-5 py-3">
                      <Insignia tono={ESTADOS_PEDIDO[p.estado].tono}>{ESTADOS_PEDIDO[p.estado].texto}</Insignia>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {datos && <Paginador paginacion={datos.paginacion} onCambiar={setPagina} />}
      </section>
      {abierto && (
        <DetallePedido
          pedido={abierto}
          onCerrar={() => setAbierto(null)}
          onCambiado={async (p) => {
            setAbierto(null);
            setAviso(`Pedido ${p.codigo}: ${ESTADOS_PEDIDO[p.estado].texto.toLowerCase()}.`);
            await recargar();
          }}
        />
      )}
    </div>
  );
}
