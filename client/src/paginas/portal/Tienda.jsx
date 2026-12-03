// Tienda del cliente: catálogo de equipos y servicios con promociones. El cliente arma un pedido y llega al administrador.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Minus, PackageCheck, Plus, Send } from 'lucide-react';
import { api } from '../../api/cliente.js';
import { useCarga } from '../../hooks/useCarga.js';
import { mensajeError } from '../../lib/errores.js';
import { peso } from '../../lib/fechas.js';
import { Boton, Cargando, ErrorCaja, Vacio } from '../../componentes/ui.jsx';

const MAX_UNIDADES = 5;

function Precio({ p }) {
  return p.precioPromocionClp ? (
    <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
      <span className="font-display text-lg font-bold cifras">{peso(p.precioPromocionClp)}</span>
      <span className="text-sm text-pizarra-500 line-through cifras">{peso(p.precioClp)}</span>
    </p>
  ) : (
    <p className="mt-2 font-display text-lg font-bold cifras">{peso(p.precioClp)}</p>
  );
}

function Contador({ valor, onCambiar, nombre }) {
  return (
    <div
      className="inline-flex items-center gap-1 rounded-lg border border-niebla-300 bg-white"
      role="group"
      aria-label={`Cantidad de ${nombre}`}
    >
      <button
        type="button"
        onClick={() => onCambiar(valor - 1)}
        aria-label="Quitar una unidad"
        className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-niebla-100"
      >
        <Minus size={16} aria-hidden />
      </button>
      <span className="w-6 text-center text-sm font-semibold cifras" aria-live="polite">
        {valor}
      </span>
      <button
        type="button"
        onClick={() => onCambiar(valor + 1)}
        disabled={valor >= MAX_UNIDADES}
        aria-label="Agregar una unidad"
        className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-niebla-100 disabled:text-pizarra-500/50"
      >
        <Plus size={16} aria-hidden />
      </button>
    </div>
  );
}

function Tarjeta({ p, cantidad, onCambiar }) {
  return (
    <li className={`rounded-2xl border bg-white p-4 ${cantidad > 0 ? 'border-lago-600' : 'border-niebla-200'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold">{p.nombre}</h3>
          <p className="mt-0.5 text-sm text-pizarra-500">{p.descripcion}</p>
        </div>
        {p.promocionTexto && (
          <span className="shrink-0 rounded-full bg-ambar-50 px-2.5 py-0.5 text-xs font-semibold text-ambar-600">{p.promocionTexto}</span>
        )}
      </div>
      <div className="flex items-end justify-between gap-3">
        <Precio p={p} />
        {cantidad > 0 ? (
          <Contador valor={cantidad} onCambiar={onCambiar} nombre={p.nombre} />
        ) : (
          <Boton variante="borde" icono={Plus} onClick={() => onCambiar(1)} aria-label={`Agregar ${p.nombre} al pedido`}>
            Agregar
          </Boton>
        )}
      </div>
    </li>
  );
}

export default function Tienda() {
  const { datos, cargando, error, recargar } = useCarga(() => api.get('/productos'));
  const [cantidades, setCantidades] = useState({});
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  const [enviado, setEnviado] = useState(null);

  if (cargando) return <Cargando />;
  if (error) return <ErrorCaja mensaje={error} reintentar={recargar} />;

  const productos = datos.productos;
  const cambiar = (id) => (n) => setCantidades((c) => ({ ...c, [id]: Math.max(0, Math.min(MAX_UNIDADES, n)) }));
  const elegidos = productos.filter((p) => (cantidades[p.id] ?? 0) > 0);
  const total = elegidos.reduce((s, p) => s + p.precioFinalClp * cantidades[p.id], 0);
  const grupos = [
    { titulo: 'Planes y servicios', lista: productos.filter((p) => p.tipo === 'servicio') },
    { titulo: 'Equipos', lista: productos.filter((p) => p.tipo === 'equipo') },
  ].filter((g) => g.lista.length > 0);

  async function enviar() {
    setErrorEnvio('');
    setEnviando(true);
    try {
      const r = await api.post('/pedidos', {
        items: elegidos.map((p) => ({ productoId: p.id, cantidad: cantidades[p.id] })),
        comentario: comentario.trim() || undefined,
      });
      setEnviado(r.pedido);
      setCantidades({});
      setComentario('');
    } catch (e) {
      setErrorEnvio(mensajeError(e));
      recargar(); // el catálogo pudo cambiar (producto retirado)
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold">Tienda</h1>
        <Link
          to="/portal/pedidos"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-lago-700 hover:underline"
        >
          <PackageCheck size={16} aria-hidden />
          Mis pedidos
        </Link>
      </div>
      <p className="text-sm text-pizarra-500">
        Pide un equipo o un servicio y CONEXSUR te contactará para coordinar la entrega y el pago. Aquí no se cobra.
      </p>

      {enviado && (
        <div role="status" className="rounded-2xl bg-coihue-50 p-4 text-sm text-coihue-600">
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle2 size={18} aria-hidden />
            Pedido {enviado.codigo} enviado
          </p>
          <p className="mt-1">
            Total {peso(enviado.totalClp)}. CONEXSUR lo revisará y te avisará aquí cuando lo confirme.{' '}
            <Link to="/portal/pedidos" className="font-semibold underline">
              Ver mis pedidos
            </Link>
          </p>
        </div>
      )}

      {productos.length === 0 ? (
        <div className="rounded-2xl border border-niebla-200 bg-white">
          <Vacio titulo="No hay productos disponibles" texto="Vuelve a revisar más tarde." />
        </div>
      ) : (
        grupos.map((g) => (
          <section key={g.titulo} aria-label={g.titulo} className="space-y-3">
            <h2 className="font-display text-lg font-semibold">{g.titulo}</h2>
            <ul className="space-y-3">
              {g.lista.map((p) => (
                <Tarjeta key={p.id} p={p} cantidad={cantidades[p.id] ?? 0} onCambiar={cambiar(p.id)} />
              ))}
            </ul>
          </section>
        ))
      )}

      {elegidos.length > 0 && (
        <section aria-label="Tu pedido" className="space-y-3 rounded-2xl border border-lago-600 bg-white p-4">
          <h2 className="font-display text-lg font-semibold">Tu pedido</h2>
          <ul className="divide-y divide-niebla-100 text-sm">
            {elegidos.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 py-2">
                <span>
                  {cantidades[p.id]} × {p.nombre}
                </span>
                <span className="font-semibold cifras">{peso(p.precioFinalClp * cantidades[p.id])}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between font-display text-lg font-bold">
            <span>Total</span>
            <span className="cifras">{peso(total)}</span>
          </p>
          <label className="block text-sm font-medium">
            Comentario (opcional)
            <textarea
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="Por ejemplo: prefiero la entrega por la tarde"
              className="mt-1.5 w-full rounded-lg border border-niebla-300 bg-white px-3 py-2.5 text-sm"
            />
          </label>
          {errorEnvio && (
            <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {errorEnvio}
            </p>
          )}
          <Boton icono={Send} cargando={enviando} onClick={enviar} className="w-full">
            Enviar pedido
          </Boton>
          <p className="text-xs text-pizarra-500">Se entregará en la dirección registrada de tu servicio.</p>
        </section>
      )}
    </div>
  );
}
