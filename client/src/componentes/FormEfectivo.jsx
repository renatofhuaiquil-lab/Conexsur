// Registro de un cobro en efectivo. Solo se registra con el técnico o el administrador en el domicilio del cliente,
// que entrega un recibo en papel con folio. El administrador lo deja aprobado; el técnico lo deja "por rendir".
import { useState } from 'react';
import { Banknote } from 'lucide-react';
import { api } from '../api/cliente.js';
import { useAuth } from '../contexto/AuthContexto.jsx';
import { useCarga } from '../hooks/useCarga.js';
import { mensajeError } from '../lib/errores.js';
import { fechaCorta, hoyISO, peso } from '../lib/fechas.js';
import { Boton, Campo, Cargando, claseInput, ErrorCaja, Panel } from './ui.jsx';

export default function FormEfectivo({ clienteId, clienteNombre, onCerrar, onRegistrado }) {
  const { usuario } = useAuth();
  const { datos, cargando, error, recargar } = useCarga(() => api.get(`/boletas?clienteId=${clienteId}`), [clienteId]);
  const [elegidas, setElegidas] = useState([]);
  const [folio, setFolio] = useState('');
  const [fecha, setFecha] = useState(hoyISO());
  const [foto, setFoto] = useState(null);
  const [errorForm, setErrorForm] = useState('');
  const [enviando, setEnviando] = useState(false);

  const porCobrar = datos?.boletas.filter((b) => b.estado !== 'pagada') ?? [];
  const total = porCobrar.filter((b) => elegidas.includes(b.id)).reduce((s, b) => s + b.montoClp, 0);
  const alternar = (id) => setElegidas((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));

  async function enviar(ev) {
    ev.preventDefault();
    setErrorForm('');
    if (elegidas.length === 0) return setErrorForm('Elige al menos una boleta.');
    setEnviando(true);
    try {
      const comprobanteId = foto ? (await api.subir('/pagos/comprobantes', foto)).comprobante.id : undefined;
      const { pago } = await api.post('/pagos/efectivo', {
        clienteId,
        boletaIds: elegidas,
        montoClp: total,
        folioRecibo: folio,
        fechaPago: fecha,
        comprobanteId,
      });
      onRegistrado(pago);
    } catch (e) {
      setErrorForm(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Panel titulo="Cobro en efectivo" subtitulo={clienteNombre} onCerrar={onCerrar}>
      {cargando ? (
        <Cargando />
      ) : error ? (
        <ErrorCaja mensaje={error} reintentar={recargar} />
      ) : (
        <form onSubmit={enviar} className="space-y-5">
          <p className="rounded-lg bg-niebla-50 p-3 text-sm text-pizarra-700">
            Registra el cobro solo si estás en el domicilio del cliente. Entrégale un recibo en papel con folio y anótalo aquí.
            {usuario.rol === 'tecnico' && ' Quedará «por rendir» hasta que el administrador reciba el dinero.'}
          </p>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Boletas que paga</legend>
            {porCobrar.length === 0 ? (
              <p className="text-sm text-pizarra-500">El cliente no tiene boletas por cobrar.</p>
            ) : (
              <ul className="divide-y divide-niebla-100 rounded-lg border border-niebla-200">
                {porCobrar.map((b) => (
                  <li key={b.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                      <input type="checkbox" checked={elegidas.includes(b.id)} onChange={() => alternar(b.id)} className="size-4" />
                      <span className="flex-1 text-sm">
                        <span className="font-semibold cifras">{b.codigo}</span> · vence {fechaCorta(b.vencimiento)}
                      </span>
                      <span className="text-sm font-semibold cifras">{peso(b.montoClp)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-right text-sm">
              Total a cobrar: <strong className="cifras">{peso(total)}</strong>
            </p>
          </fieldset>
          <Campo etiqueta="Folio del recibo en papel" ayuda="El número impreso en el talonario. No se puede repetir.">
            <input className={claseInput} value={folio} onChange={(e) => setFolio(e.target.value)} required maxLength={20} />
          </Campo>
          <Campo etiqueta="Fecha del cobro">
            <input type="date" className={claseInput} value={fecha} max={hoyISO()} onChange={(e) => setFecha(e.target.value)} required />
          </Campo>
          <Campo etiqueta="Foto del recibo (opcional)" ayuda="JPG, PNG o PDF de hasta 5 MB.">
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              onChange={(e) => setFoto(e.target.files[0] ?? null)}
              className="text-sm"
            />
          </Campo>
          {errorForm && (
            <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {errorForm}
            </p>
          )}
          <Boton type="submit" icono={Banknote} cargando={enviando} disabled={porCobrar.length === 0} className="w-full">
            Registrar cobro
          </Boton>
        </form>
      )}
    </Panel>
  );
}
