// Panel con el detalle de una visita. El administrador puede asignar técnico y confirmar (HU-09).
import { useState } from 'react';
import { Banknote, CheckCircle2, ClipboardCheck, MapPin, UserRound, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/cliente.js';
import { ESTADOS_VISITA, TIPOS_VISITA } from '../lib/etiquetas.js';
import { fechaLarga, yaComenzo } from '../lib/fechas.js';
import { mensajeError } from '../lib/errores.js';
import { Boton, Campo, claseInput, Insignia, Panel } from './ui.jsx';
import FormEfectivo from './FormEfectivo.jsx';

function Dato({ etiqueta, children }) {
  return (
    <div className="py-3 first:pt-0">
      <dt className="text-xs font-semibold text-pizarra-500">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

export default function DetalleVisita({ visita, esAdmin, tecnicos, onCerrar, onActualizada }) {
  const [tecnicoId, setTecnicoId] = useState(tecnicos?.[0]?.id ?? '');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [cobrado, setCobrado] = useState('');
  const [nota, setNota] = useState('');
  const [confirmandoCancelar, setConfirmandoCancelar] = useState(false);
  const tipo = TIPOS_VISITA[visita.tipo];
  const estado = ESTADOS_VISITA[visita.estado];

  async function confirmar() {
    setError('');
    setEnviando(true);
    try {
      await api.patch(`/visitas/${visita.id}/confirmar`, { tecnicoId });
      onActualizada();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  async function cambiarEstado(accion, cuerpo) {
    setError('');
    setEnviando(true);
    try {
      await api.patch(`/visitas/${visita.id}/${accion}`, cuerpo);
      onActualizada();
    } catch (e) {
      setError(mensajeError(e));
      setConfirmandoCancelar(false);
    } finally {
      setEnviando(false);
    }
  }
  const comenzo = yaComenzo(visita.fecha, visita.horaInicio);

  return (
    <Panel titulo={`Visita ${visita.codigo}`} subtitulo={tipo.texto} onCerrar={onCerrar}>
      <div className="mb-4 flex items-center gap-2">
        <Insignia tono={estado.tono}>{estado.texto}</Insignia>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tipo.suave}`}>{tipo.texto}</span>
      </div>
      <dl className="divide-y divide-niebla-200">
        <Dato etiqueta="Cliente">
          {esAdmin ? (
            <Link to={`/admin/clientes/${visita.clienteId}`} className="font-semibold text-lago-700 hover:underline">
              {visita.clienteNombre}
            </Link>
          ) : (
            <span className="font-semibold">{visita.clienteNombre}</span>
          )}
        </Dato>
        <Dato etiqueta="Dirección">
          <span className="inline-flex items-start gap-1.5">
            <MapPin size={15} className="mt-0.5 shrink-0 text-pizarra-500" aria-hidden />
            {visita.direccion}, {visita.comuna}
          </span>
        </Dato>
        <Dato etiqueta="Fecha y hora">
          <span className="inline-block first-letter:uppercase">{fechaLarga(visita.fecha)}</span>, {visita.horaInicio} a {visita.horaFin}
        </Dato>
        <Dato etiqueta="Motivo">{visita.motivo}</Dato>
        {visita.estado === 'realizada' && visita.notaTecnico && <Dato etiqueta="Nota del técnico">{visita.notaTecnico}</Dato>}
        <Dato etiqueta="Técnico">
          {visita.tecnicoNombre ? (
            <span className="inline-flex items-center gap-1.5">
              <UserRound size={15} className="text-pizarra-500" aria-hidden />
              {visita.tecnicoNombre}
            </span>
          ) : (
            <span className="text-pizarra-500">Sin asignar</span>
          )}
        </Dato>
      </dl>

      {visita.estado === 'confirmada' && (
        <div className="mt-6 rounded-lg border border-niebla-200 p-4">
          <p className="text-sm font-semibold">Cobro en el domicilio</p>
          <p className="mt-0.5 text-xs text-pizarra-500">
            Si el cliente paga en efectivo durante la visita, regístralo y entrégale un recibo con folio.
          </p>
          {cobrado && (
            <p role="status" className="mt-2 text-sm text-coihue-600">
              {cobrado}
            </p>
          )}
          <Boton
            variante="borde"
            icono={Banknote}
            onClick={() => {
              setCobrado('');
              setCobrando(true);
            }}
            className="mt-3"
          >
            Registrar pago en efectivo
          </Boton>
        </div>
      )}
      {cobrando && (
        <FormEfectivo
          clienteId={visita.clienteId}
          clienteNombre={visita.clienteNombre}
          onCerrar={() => setCobrando(false)}
          onRegistrado={(p) => {
            setCobrando(false);
            setCobrado(`Cobro ${p.codigo} registrado.`);
          }}
        />
      )}

      {!esAdmin && visita.estado === 'confirmada' && (
        <div className="mt-6 space-y-3 rounded-lg bg-niebla-50 p-4">
          <p className="text-sm font-semibold">Cierre de la visita</p>
          {comenzo ? (
            <>
              <Campo etiqueta="Nota del trabajo realizado" ayuda="El cliente la verá en su portal. Mínimo 5 caracteres.">
                <textarea
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  rows={3}
                  maxLength={500}
                  className={claseInput}
                  placeholder="Por ejemplo: se reemplazó el conector y se verificó la señal"
                />
              </Campo>
              {error && (
                <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
                  {error}
                </p>
              )}
              <Boton
                icono={ClipboardCheck}
                cargando={enviando}
                disabled={nota.trim().length < 5}
                onClick={() => cambiarEstado('realizar', { nota })}
                className="w-full"
              >
                Marcar como realizada
              </Boton>
            </>
          ) : (
            <p className="text-sm text-pizarra-500">Podrás registrarla como realizada desde las {visita.horaInicio}.</p>
          )}
        </div>
      )}

      {esAdmin && ['solicitada', 'confirmada'].includes(visita.estado) && (
        <div className="mt-6 rounded-lg border border-niebla-200 p-4">
          <p className="text-sm font-semibold">Cancelar la visita</p>
          <p className="mt-0.5 text-xs text-pizarra-500">El horario queda libre y la visita sale del calendario.</p>
          {visita.estado === 'confirmada' && error && (
            <p role="alert" className="mt-2 rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {error}
            </p>
          )}
          {confirmandoCancelar ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm">¿Seguro?</span>
              <Boton variante="peligro" icono={XCircle} cargando={enviando} onClick={() => cambiarEstado('cancelar')}>
                Sí, cancelar visita
              </Boton>
              <Boton variante="fantasma" onClick={() => setConfirmandoCancelar(false)}>
                Volver
              </Boton>
            </div>
          ) : (
            <Boton variante="borde" className="mt-3" onClick={() => setConfirmandoCancelar(true)}>
              Cancelar visita
            </Boton>
          )}
        </div>
      )}

      {esAdmin && visita.estado === 'solicitada' && (
        <div className="mt-6 space-y-4 rounded-lg bg-niebla-50 p-4">
          <p className="text-sm font-semibold">Asignar técnico y confirmar</p>
          <Campo etiqueta="Técnico">
            <select value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={claseInput}>
              {tecnicos.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </Campo>
          {error && (
            <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
              {error}
            </p>
          )}
          <Boton icono={CheckCircle2} cargando={enviando} onClick={confirmar} className="w-full">
            Confirmar visita
          </Boton>
        </div>
      )}
    </Panel>
  );
}
