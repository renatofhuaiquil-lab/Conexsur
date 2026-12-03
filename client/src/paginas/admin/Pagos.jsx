// Pagos: validación de transferencias y efectivo por rendir, generación de boletas y cobro en efectivo.
import { useState } from 'react';
import { Banknote, CalendarPlus, CheckCircle2, CreditCard } from 'lucide-react';
import { api } from '../../api/cliente.js';
import { useCarga } from '../../hooks/useCarga.js';
import { ESTADOS_PAGO, METODOS_PAGO } from '../../lib/etiquetas.js';
import { mensajeError } from '../../lib/errores.js';
import { fechaCorta, hoyISO, peso } from '../../lib/fechas.js';
import { Boton, Campo, Cargando, claseInput, ErrorCaja, Insignia, Paginador, Vacio } from '../../componentes/ui.jsx';
import DetallePago from '../../componentes/DetallePago.jsx';
import FormEfectivo from '../../componentes/FormEfectivo.jsx';

const PESTANAS = [
  { id: 'validar', texto: 'Por validar', filtro: (p) => ['en_revision', 'por_rendir'].includes(p.estado) },
  { id: 'aprobado', texto: 'Aprobados', filtro: (p) => p.estado === 'aprobado' },
  { id: 'cerrados', texto: 'Rechazados y anulados', filtro: (p) => ['rechazado', 'anulado', 'fraude'].includes(p.estado) },
  { id: 'todos', texto: 'Todos', filtro: () => true },
];

function mensajeResultado(accion, r) {
  if (accion === 'aprobar')
    return `Pago ${r.pago.codigo} aprobado.${r.sugerirReactivar ? ' El cliente no tiene deuda y su servicio está cortado: reactívalo desde su ficha.' : ''}`;
  if (accion === 'fraude')
    return `Pago ${r.pago.codigo} marcado como fraude. El servicio del cliente quedó cortado: programa una visita técnica al domicilio.`;
  return `Pago ${r.pago.codigo} ${r.pago.estado === 'rechazado' ? 'rechazado' : 'anulado'}.`;
}

function GenerarBoletas({ onGeneradas }) {
  const [periodo, setPeriodo] = useState(hoyISO().slice(0, 7));
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  async function generar(ev) {
    ev.preventDefault();
    setError('');
    setMensaje('');
    setCargando(true);
    try {
      const r = await api.post('/boletas/generar', { periodo });
      setMensaje(
        `${r.creadas} ${r.creadas === 1 ? 'boleta creada' : 'boletas creadas'}, ${r.yaExistian} ya existían${r.clientesSinPlan ? `, ${r.clientesSinPlan} clientes activos sin plan quedaron sin boleta` : ''}.`,
      );
      onGeneradas();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }

  return (
    <form onSubmit={generar} className="rounded-xl border border-niebla-200 bg-white p-4">
      <p className="text-sm font-semibold">Generar boletas del mes</p>
      <p className="mt-0.5 text-xs text-pizarra-500">
        Crea una boleta por cada cliente activo con plan, con vencimiento el día 10. Si ya existe, no la duplica.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Mes">
          <input type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} required className={claseInput} />
        </Campo>
        <Boton type="submit" variante="oscuro" icono={CalendarPlus} cargando={cargando}>
          Generar
        </Boton>
      </div>
      {mensaje && (
        <p role="status" className="mt-3 text-sm text-coihue-600">
          {mensaje}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-copihue-600">
          {error}
        </p>
      )}
    </form>
  );
}

function ElegirCliente({ onElegido, onCerrar }) {
  const { datos, cargando, error, recargar } = useCarga(() => api.get('/clientes?porPagina=100'));
  const [id, setId] = useState('');
  if (cargando) return <Cargando />;
  if (error) return <ErrorCaja mensaje={error} reintentar={recargar} />;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onElegido(datos.clientes.find((c) => c.id === id));
      }}
      className="flex flex-wrap items-end gap-3 rounded-xl border border-niebla-200 bg-white p-4"
    >
      <Campo etiqueta="Cliente que paga en efectivo">
        <select value={id} onChange={(e) => setId(e.target.value)} required className={claseInput}>
          <option value="">Elige un cliente</option>
          {datos.clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre} · {c.rut}
            </option>
          ))}
        </select>
      </Campo>
      <Boton type="submit" icono={Banknote}>
        Continuar
      </Boton>
      <Boton type="button" variante="fantasma" onClick={onCerrar}>
        Cancelar
      </Boton>
    </form>
  );
}

export default function Pagos() {
  const [pagina, setPagina] = useState(1);
  const { datos, cargando, error, recargar } = useCarga(() => api.get(`/pagos?porPagina=50&pagina=${pagina}`), [pagina]);
  const [pestana, setPestana] = useState('validar');
  const [detalle, setDetalle] = useState(null);
  const [aviso, setAviso] = useState('');
  const [eligiendo, setEligiendo] = useState(false);
  const [efectivo, setEfectivo] = useState(null);

  if (cargando) return <Cargando />;
  if (error) return <ErrorCaja mensaje={error} reintentar={recargar} />;
  const pagos = datos.pagos;
  const activa = PESTANAS.find((p) => p.id === pestana);
  const filas = pagos.filter(activa.filtro);

  async function alResolver(accion, r) {
    setDetalle(null);
    setAviso(mensajeResultado(accion, r));
    await recargar();
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Pagos</h1>
        <Boton
          variante="borde"
          icono={Banknote}
          onClick={() => {
            setAviso('');
            setEligiendo(true);
          }}
        >
          Registrar pago en efectivo
        </Boton>
      </header>

      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-coihue-50 p-4 text-sm text-coihue-600">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden />
          {aviso}
        </p>
      )}
      {eligiendo && (
        <ElegirCliente
          onCerrar={() => setEligiendo(false)}
          onElegido={(c) => {
            setEligiendo(false);
            setEfectivo(c);
          }}
        />
      )}

      <section className="rounded-xl border border-niebla-200 bg-white">
        <div role="tablist" aria-label="Estado de los pagos" className="flex gap-1 overflow-x-auto border-b border-niebla-200 px-3 pt-2">
          {PESTANAS.map((p) => {
            const n = pagos.filter(p.filtro).length;
            return (
              <button
                key={p.id}
                role="tab"
                aria-selected={pestana === p.id}
                onClick={() => setPestana(p.id)}
                className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${pestana === p.id ? 'border-lago-600 text-lago-700' : 'border-transparent text-pizarra-500 hover:text-pizarra-900'}`}
              >
                {p.texto} <span className="ml-1 rounded-full bg-niebla-100 px-2 py-0.5 text-xs cifras">{n}</span>
              </button>
            );
          })}
        </div>
        {filas.length === 0 ? (
          <Vacio
            icono={CreditCard}
            titulo="No hay pagos en esta lista"
            texto="Cuando un cliente envíe un comprobante o se registre un cobro en efectivo, aparecerá aquí."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs text-pizarra-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Pago</th>
                  <th className="px-3 py-3 font-semibold">Cliente</th>
                  <th className="px-3 py-3 font-semibold">Método</th>
                  <th className="px-3 py-3 text-right font-semibold">Monto</th>
                  <th className="px-3 py-3 font-semibold">Fecha</th>
                  <th className="px-5 py-3 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-niebla-100">
                {filas.map((p) => (
                  <tr key={p.id} className="cursor-pointer hover:bg-niebla-50" onClick={() => setDetalle(p)}>
                    <td className="px-5 py-3">
                      <button
                        className="font-semibold text-lago-700 cifras hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetalle(p);
                        }}
                      >
                        {p.codigo}
                      </button>
                    </td>
                    <td className="px-3 py-3">{p.clienteNombre}</td>
                    <td className="px-3 py-3">{METODOS_PAGO[p.metodo]}</td>
                    <td className="px-3 py-3 text-right font-semibold cifras">{peso(p.montoClp)}</td>
                    <td className="px-3 py-3 cifras">{fechaCorta(p.fechaPago)}</td>
                    <td className="px-5 py-3">
                      <Insignia tono={ESTADOS_PAGO[p.estado].tono}>{ESTADOS_PAGO[p.estado].texto}</Insignia>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {datos.paginacion.paginas > 1 && (
          <p className="px-5 pb-1 text-xs text-pizarra-500">Los contadores y filtros corresponden a esta página.</p>
        )}
        <Paginador paginacion={datos.paginacion} onCambiar={setPagina} />
      </section>

      <GenerarBoletas onGeneradas={recargar} />

      {detalle && <DetallePago pago={detalle} onCerrar={() => setDetalle(null)} onResuelto={alResolver} />}
      {efectivo && (
        <FormEfectivo
          clienteId={efectivo.id}
          clienteNombre={efectivo.nombre}
          onCerrar={() => setEfectivo(null)}
          onRegistrado={(p) => {
            setEfectivo(null);
            setAviso(`Cobro ${p.codigo} registrado (${ESTADOS_PAGO[p.estado].texto.toLowerCase()}).`);
            recargar();
          }}
        />
      )}
    </div>
  );
}
