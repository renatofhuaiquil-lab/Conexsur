// Panel del administrador para revisar un pago: ve el comprobante, lo compara con la cartola y decide.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, ExternalLink, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '../api/cliente.js';
import { ESTADOS_PAGO, METODOS_PAGO } from '../lib/etiquetas.js';
import { mensajeError } from '../lib/errores.js';
import { fechaCorta, fechaHora, peso } from '../lib/fechas.js';
import { Boton, Campo, claseInput, Insignia, Panel } from './ui.jsx';

function Dato({ etiqueta, children }) {
  return (
    <div className="py-3 first:pt-0">
      <dt className="text-xs font-semibold text-pizarra-500">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

const MODOS = {
  rechazar: {
    titulo: 'Rechazar pago',
    ayuda: 'El cliente verá este motivo y podrá enviar el comprobante de nuevo.',
    boton: 'Rechazar',
    variante: 'peligro',
    icono: XCircle,
  },
  anular: {
    titulo: 'Anular pago aprobado',
    ayuda: 'Las boletas volverán a quedar por cobrar.',
    boton: 'Anular',
    variante: 'peligro',
    icono: Ban,
  },
  fraude: {
    titulo: 'Marcar comprobante falso',
    ayuda:
      'Se cortará el servicio del cliente y deberás enviar un técnico al domicilio. Úsalo solo si confirmaste que el comprobante es falso; si solo no coincide, rechaza el pago.',
    boton: 'Marcar como fraude',
    variante: 'peligro',
    icono: ShieldAlert,
  },
};

export default function DetallePago({ pago, onCerrar, onResuelto }) {
  const [modo, setModo] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [sinVista, setSinVista] = useState(false);
  const estado = ESTADOS_PAGO[pago.estado];
  const urlComprobante = `/api/pagos/${pago.id}/comprobante`;

  const puedeRevisar = ['en_revision', 'por_rendir'].includes(pago.estado);
  const puedeAnular = pago.estado === 'aprobado';
  const puedeFraude = pago.metodo === 'transferencia' && ['en_revision', 'aprobado'].includes(pago.estado);

  async function ejecutar(accion, cuerpo) {
    setError('');
    setEnviando(true);
    try {
      const r = await api.post(`/pagos/${pago.id}/${accion}`, cuerpo);
      onResuelto(accion, r);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Panel titulo={`Pago ${pago.codigo}`} subtitulo={`${METODOS_PAGO[pago.metodo]} · ${peso(pago.montoClp)}`} onCerrar={onCerrar}>
      <div className="mb-4">
        <Insignia tono={estado.tono}>{estado.texto}</Insignia>
      </div>
      <dl className="divide-y divide-niebla-200">
        <Dato etiqueta="Cliente">
          <Link to={`/admin/clientes/${pago.clienteId}`} className="font-semibold text-lago-700 hover:underline">
            {pago.clienteNombre}
          </Link>{' '}
          <span className="text-pizarra-500 cifras">{pago.clienteRut}</span>
        </Dato>
        <Dato etiqueta="Boletas">
          {pago.boletas.map((b) => (
            <span key={b.id} className="mr-3 inline-block cifras">
              <strong>{b.codigo}</strong> · {peso(b.montoClp)}
            </span>
          ))}
        </Dato>
        <Dato etiqueta="Fecha del pago">
          <span className="cifras">{fechaCorta(pago.fechaPago)}</span>
        </Dato>
        {pago.metodo === 'transferencia' ? (
          <Dato etiqueta="Datos para comparar con la cartola">
            <span className="cifras">
              Operación <strong>{pago.nroOperacion}</strong>
            </span>{' '}
            · {pago.bancoOrigen}
            <br />
            Monto exacto: <strong className="cifras">{peso(pago.montoClp)}</strong> · Glosa: {pago.boletas.map((b) => b.codigo).join(', ')}
          </Dato>
        ) : (
          <Dato etiqueta="Recibo en papel">
            Folio <strong className="cifras">{pago.folioRecibo}</strong>
          </Dato>
        )}
        <Dato etiqueta="Registrado por">
          {pago.registradoPor} · <span className="cifras">{fechaHora(pago.creadoEn)}</span>
        </Dato>
        {pago.revisadoPor && (
          <Dato etiqueta="Revisado por">
            {pago.revisadoPor} · <span className="cifras">{fechaHora(pago.revisadoEn)}</span>
          </Dato>
        )}
        {pago.motivo && <Dato etiqueta="Motivo">{pago.motivo}</Dato>}
        {pago.tieneComprobante && (
          <Dato etiqueta={pago.metodo === 'efectivo' ? 'Foto del recibo' : 'Comprobante'}>
            {!sinVista && (
              <img
                src={urlComprobante}
                alt="Comprobante del pago"
                onError={() => setSinVista(true)}
                className="mb-2 max-h-72 rounded-lg border border-niebla-200 object-contain"
              />
            )}
            <a
              href={urlComprobante}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-lago-700 hover:underline"
            >
              Abrir en una pestaña nueva <ExternalLink size={14} aria-hidden />
            </a>
          </Dato>
        )}
      </dl>

      {modo ? (
        <form
          className="mt-6 space-y-3 rounded-lg bg-niebla-50 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            ejecutar(modo, { motivo });
          }}
        >
          <p className="text-sm font-semibold">{MODOS[modo].titulo}</p>
          <p className="text-xs text-pizarra-500">{MODOS[modo].ayuda}</p>
          <Campo etiqueta="Motivo">
            <textarea
              className={claseInput}
              rows={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              required
              minLength={5}
              maxLength={300}
            />
          </Campo>
          {error && (
            <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Boton type="submit" variante={MODOS[modo].variante} icono={MODOS[modo].icono} cargando={enviando}>
              {MODOS[modo].boton}
            </Boton>
            <Boton
              type="button"
              variante="fantasma"
              onClick={() => {
                setModo(null);
                setMotivo('');
                setError('');
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      ) : (
        <div className="mt-6 space-y-3">
          {error && (
            <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {error}
            </p>
          )}
          {puedeRevisar && (
            <div className="flex flex-wrap gap-2">
              <Boton icono={CheckCircle2} cargando={enviando} onClick={() => ejecutar('aprobar')}>
                Aprobar: el dinero llegó
              </Boton>
              <Boton variante="peligro" icono={XCircle} onClick={() => setModo('rechazar')}>
                Rechazar
              </Boton>
            </div>
          )}
          {puedeAnular && (
            <Boton variante="borde" icono={Ban} onClick={() => setModo('anular')}>
              Anular pago
            </Boton>
          )}
          {puedeFraude && (
            <Boton variante="peligro" icono={ShieldAlert} onClick={() => setModo('fraude')}>
              Marcar comprobante falso
            </Boton>
          )}
        </div>
      )}
    </Panel>
  );
}
