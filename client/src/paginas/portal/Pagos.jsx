// HU-13 y pagos: boletas por cobrar, pago por transferencia con comprobante y estado de cada pago.
import { useState } from 'react';
import { AlertTriangle, Banknote, CheckCircle2, Landmark } from 'lucide-react';
import { api } from '../../api/cliente.js';
import { useCarga } from '../../hooks/useCarga.js';
import { ESTADOS_BOLETA, ESTADOS_PAGO, METODOS_PAGO } from '../../lib/etiquetas.js';
import { fechaCorta, peso } from '../../lib/fechas.js';
import { Boton, Cargando, ErrorCaja, Insignia } from '../../componentes/ui.jsx';
import PagoTransferencia from '../../componentes/PagoTransferencia.jsx';

const mes = (iso) => {
  const t = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(new Date(`${iso}T12:00:00`));
  return t[0].toUpperCase() + t.slice(1);
};
const textoVencimiento = (d) =>
  d < 0 ? `Venció hace ${-d} ${-d === 1 ? 'día' : 'días'}` : d === 0 ? 'Vence hoy' : `Vence en ${d} ${d === 1 ? 'día' : 'días'}`;

export default function Pagos() {
  const boletas = useCarga(() => api.get('/portal/boletas'));
  const pagos = useCarga(() => api.get('/pagos/mios'));
  const [elegidas, setElegidas] = useState(null); // null = sin tocar: se propone la boleta más antigua por pagar
  const [abierto, setAbierto] = useState(false);
  const [aviso, setAviso] = useState('');

  if (boletas.cargando || pagos.cargando) return <Cargando />;
  if (boletas.error) return <ErrorCaja mensaje={boletas.error} reintentar={boletas.recargar} />;
  if (pagos.error) return <ErrorCaja mensaje={pagos.error} reintentar={pagos.recargar} />;

  const porPagar = boletas.datos.boletas.filter((b) => b.estado !== 'pagada');
  const pagables = porPagar.filter((b) => !b.pagoEstado && !b.bloqueada); // las que ya tienen un pago en revisión no se vuelven a pagar
  const masAntigua = pagables.at(-1);
  const seleccion = elegidas ?? (masAntigua ? [masAntigua.id] : []);
  const seleccionadas = pagables.filter((b) => seleccion.includes(b.id));
  const total = seleccionadas.reduce((s, b) => s + b.montoClp, 0);
  const historial = boletas.datos.boletas.filter((b) => b.estado === 'pagada');
  const alternar = (id) => setElegidas(seleccion.includes(id) ? seleccion.filter((x) => x !== id) : [...seleccion, id]);

  function alEnviar() {
    setAbierto(false);
    setElegidas(null);
    setAviso('Recibimos tu comprobante. CONEXSUR lo revisará contra la cartola del banco y te avisaremos aquí el resultado.');
    boletas.recargar();
    pagos.recargar();
  }

  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-bold">Pagos</h1>

      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-coihue-50 p-4 text-sm text-coihue-600">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden />
          {aviso}
        </p>
      )}

      {porPagar.length > 0 ? (
        <section className="rounded-2xl border border-niebla-200 bg-white p-5">
          <p className="text-sm text-pizarra-700">
            Plan {boletas.datos.cliente.planNombre} · {boletas.datos.cliente.planVelocidadMbps} Mbps
          </p>
          <ul className="mt-3 divide-y divide-niebla-100">
            {porPagar.map((b) => {
              const estado = ESTADOS_BOLETA[b.vencida ? 'vencida' : b.estado];
              return (
                <li key={b.id}>
                  <label className={`flex items-start gap-3 py-3 ${b.pagoEstado || b.bloqueada ? '' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      disabled={Boolean(b.pagoEstado) || b.bloqueada}
                      checked={seleccion.includes(b.id)}
                      onChange={() => alternar(b.id)}
                      aria-label={`Pagar ${mes(b.periodo)}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{mes(b.periodo)}</span>
                        <span className="text-xs text-pizarra-500 cifras">{b.codigo}</span>
                      </span>
                      <span
                        className={`mt-0.5 inline-flex items-center gap-1.5 text-xs font-semibold ${b.alerta ? 'text-ambar-600' : 'text-pizarra-500'}`}
                      >
                        {b.alerta && <AlertTriangle size={14} aria-hidden />}
                        {textoVencimiento(b.diasRestantes)} · {fechaCorta(b.vencimiento)}
                      </span>
                      {b.bloqueada && (
                        <span className="mt-1 block text-xs font-semibold text-copihue-600">
                          Superó el máximo de intentos. Contacta a CONEXSUR.
                        </span>
                      )}
                    </span>
                    <span className="text-right">
                      <span className="block font-display text-lg font-bold cifras">{peso(b.montoClp)}</span>
                      {b.pagoEstado ? (
                        <Insignia tono={ESTADOS_PAGO[b.pagoEstado].tono}>{ESTADOS_PAGO[b.pagoEstado].texto}</Insignia>
                      ) : (
                        <Insignia tono={estado.tono}>{estado.texto}</Insignia>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {pagables.length > 0 ? (
            <>
              <Boton
                icono={Landmark}
                disabled={seleccionadas.length === 0}
                onClick={() => {
                  setAviso('');
                  setAbierto(true);
                }}
                className="mt-4 w-full"
              >
                Pagar por transferencia{total > 0 ? ` · ${peso(total)}` : ''}
              </Boton>
              <p className="mt-3 flex items-start gap-2 text-xs text-pizarra-500">
                <Banknote size={15} className="mt-0.5 shrink-0" aria-hidden />
                También puedes pagar en efectivo cuando el técnico o el administrador te visite: te entregan un recibo con folio.
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-pizarra-700">Tus pagos están en revisión. Te mostraremos el resultado aquí.</p>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-niebla-200 bg-white p-5 text-sm text-pizarra-700">
          No tienes boletas pendientes. ¡Estás al día!
        </section>
      )}

      <section>
        <h2 className="mb-2 font-display text-base font-semibold">Mis pagos</h2>
        <ul className="divide-y divide-niebla-100 overflow-hidden rounded-2xl border border-niebla-200 bg-white">
          {pagos.datos.pagos.map((p) => (
            <li key={p.id} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">
                    {peso(p.montoClp)} · {METODOS_PAGO[p.metodo]}
                  </p>
                  <p className="text-xs text-pizarra-500">
                    <span className="cifras">{p.codigo}</span> · {p.boletas.map((b) => b.codigo).join(', ')} · {fechaCorta(p.fechaPago)}
                  </p>
                </div>
                <Insignia tono={ESTADOS_PAGO[p.estado].tono}>{ESTADOS_PAGO[p.estado].texto}</Insignia>
              </div>
              {p.motivo && (
                <p className="mt-2 rounded-lg bg-niebla-50 px-3 py-2 text-xs text-pizarra-700">
                  <strong>Motivo:</strong> {p.motivo}
                </p>
              )}
            </li>
          ))}
          {pagos.datos.pagos.length === 0 && <li className="px-4 py-6 text-center text-sm text-pizarra-500">Aún no has enviado pagos.</li>}
        </ul>
      </section>

      {historial.length > 0 && (
        <section>
          <h2 className="mb-2 font-display text-base font-semibold">Boletas pagadas</h2>
          <ul className="divide-y divide-niebla-100 overflow-hidden rounded-2xl border border-niebla-200 bg-white">
            {historial.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">{mes(b.periodo)}</p>
                  <p className="text-xs text-pizarra-500 cifras">
                    {b.codigo} · {peso(b.montoClp)}
                  </p>
                </div>
                <Insignia tono={ESTADOS_BOLETA.pagada.tono}>{ESTADOS_BOLETA.pagada.texto}</Insignia>
              </li>
            ))}
          </ul>
        </section>
      )}

      {abierto && <PagoTransferencia boletas={seleccionadas} onCerrar={() => setAbierto(false)} onEnviado={alEnviar} />}
    </div>
  );
}
