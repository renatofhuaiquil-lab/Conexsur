// Panel del portal para pagar por transferencia: datos de la cuenta, monto exacto, glosa y subida del comprobante.
import { useState } from 'react';
import { Copy, Upload } from 'lucide-react';
import { api } from '../api/cliente.js';
import { useCarga } from '../hooks/useCarga.js';
import { mensajeError } from '../lib/errores.js';
import { hoyISO, peso } from '../lib/fechas.js';
import { Boton, Campo, Cargando, claseInput, ErrorCaja, Panel } from './ui.jsx';

const MAX_BYTES = 5 * 1024 * 1024;
const TIPOS = ['image/jpeg', 'image/png', 'application/pdf'];

function Fila({ etiqueta, valor }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-sm">
      <dt className="text-pizarra-500">{etiqueta}</dt>
      <dd className="text-right font-semibold">{valor}</dd>
    </div>
  );
}

export default function PagoTransferencia({ boletas, onCerrar, onEnviado }) {
  const { datos, cargando, error, recargar } = useCarga(() => api.get('/pagos/instrucciones'));
  const [banco, setBanco] = useState('');
  const [operacion, setOperacion] = useState('');
  const [fecha, setFecha] = useState(hoyISO());
  const [archivo, setArchivo] = useState(null);
  const [errorForm, setErrorForm] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const total = boletas.reduce((s, b) => s + b.montoClp, 0);
  const glosa = boletas.map((b) => b.codigo).join(', ');

  function elegirArchivo(e) {
    const f = e.target.files[0] ?? null;
    setErrorForm('');
    if (f && !TIPOS.includes(f.type)) {
      setArchivo(null);
      return setErrorForm('El comprobante debe ser JPG, PNG o PDF.');
    }
    if (f && f.size > MAX_BYTES) {
      setArchivo(null);
      return setErrorForm('El archivo supera los 5 MB.');
    }
    setArchivo(f);
  }

  async function copiarGlosa() {
    try {
      await navigator.clipboard.writeText(glosa);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* sin permiso de portapapeles */
    }
  }

  async function enviar(ev) {
    ev.preventDefault();
    setErrorForm('');
    if (!archivo) return setErrorForm('Sube la captura o el PDF del comprobante.');
    setEnviando(true);
    try {
      const { comprobante } = await api.subir('/pagos/comprobantes', archivo);
      await api.post('/pagos/transferencia', {
        boletaIds: boletas.map((b) => b.id),
        montoClp: total,
        nroOperacion: operacion,
        bancoOrigen: banco,
        fechaPago: fecha,
        comprobanteId: comprobante.id,
      });
      onEnviado();
    } catch (e) {
      setErrorForm(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Panel
      titulo="Pagar por transferencia"
      subtitulo={`${boletas.length} ${boletas.length === 1 ? 'boleta' : 'boletas'}`}
      onCerrar={onCerrar}
    >
      {cargando ? (
        <Cargando />
      ) : error ? (
        <ErrorCaja mensaje={error} reintentar={recargar} />
      ) : (
        <form onSubmit={enviar} className="space-y-5">
          <section aria-label="Datos para transferir" className="rounded-lg bg-niebla-50 p-4">
            <p className="text-xs font-semibold text-pizarra-500">Transfiere exactamente</p>
            <p className="font-display text-3xl font-bold cifras">{peso(total)}</p>
            <dl className="mt-3 divide-y divide-niebla-200">
              <Fila etiqueta="Banco" valor={datos.cuenta.banco} />
              <Fila etiqueta="Tipo de cuenta" valor={datos.cuenta.tipoCuenta} />
              <Fila etiqueta="N° de cuenta" valor={datos.cuenta.numero} />
              <Fila etiqueta="Titular" valor={datos.cuenta.titular} />
              <Fila etiqueta="RUT" valor={datos.cuenta.rut} />
              <Fila etiqueta="Correo" valor={datos.cuenta.correo} />
            </dl>
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-lago-500/30 bg-white px-3 py-2">
              <div>
                <p className="text-xs text-pizarra-500">Comentario de la transferencia</p>
                <p className="text-sm font-bold cifras">{glosa}</p>
              </div>
              <button
                type="button"
                onClick={copiarGlosa}
                aria-label="Copiar comentario"
                className="inline-flex items-center gap-1 rounded-md p-2 text-xs font-semibold text-lago-700 hover:bg-lago-50"
              >
                <Copy size={15} aria-hidden />
                {copiado ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </section>
          <ul className="list-disc space-y-1 pl-5 text-xs text-pizarra-500">
            {datos.reglas.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>

          <Campo etiqueta="Banco desde el que transferiste">
            <input className={claseInput} value={banco} onChange={(e) => setBanco(e.target.value)} required minLength={2} maxLength={40} />
          </Campo>
          <Campo etiqueta="Número de operación" ayuda="Aparece en el comprobante del banco.">
            <input
              className={claseInput}
              value={operacion}
              onChange={(e) => setOperacion(e.target.value)}
              required
              minLength={4}
              maxLength={30}
            />
          </Campo>
          <Campo etiqueta="Fecha de la transferencia">
            <input type="date" className={claseInput} value={fecha} max={hoyISO()} onChange={(e) => setFecha(e.target.value)} required />
          </Campo>
          <Campo etiqueta="Comprobante" ayuda="Captura de pantalla o PDF, de hasta 5 MB.">
            <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={elegirArchivo} required className="text-sm" />
          </Campo>
          {errorForm && (
            <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {errorForm}
            </p>
          )}
          <Boton type="submit" icono={Upload} cargando={enviando} className="w-full">
            Enviar comprobante
          </Boton>
          <p className="text-center text-xs text-pizarra-500">
            CONEXSUR confirma el pago contra la cartola del banco. Tu boleta sigue pendiente hasta entonces.
          </p>
        </form>
      )}
    </Panel>
  );
}
