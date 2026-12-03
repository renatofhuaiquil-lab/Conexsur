// Catálogo de equipos y servicios con promociones. Lo que se publica aquí aparece en la tienda del cliente.
import { useState } from 'react';
import { CheckCircle2, Plus, Tags } from 'lucide-react';
import { api } from '../../api/cliente.js';
import { useCarga } from '../../hooks/useCarga.js';
import { TIPOS_PRODUCTO } from '../../lib/etiquetas.js';
import { peso } from '../../lib/fechas.js';
import { Boton, Campo, Cargando, claseInput, ErrorCaja, Insignia, Panel, Vacio } from '../../componentes/ui.jsx';

const NUEVO = {
  nombre: '',
  descripcion: '',
  tipo: 'equipo',
  precioClp: '',
  conPromocion: false,
  precioPromocionClp: '',
  promocionTexto: '',
  activo: true,
};

const desdeProducto = (p) => ({
  nombre: p.nombre,
  descripcion: p.descripcion,
  tipo: p.tipo,
  precioClp: String(p.precioClp),
  conPromocion: p.precioPromocionClp != null,
  precioPromocionClp: p.precioPromocionClp != null ? String(p.precioPromocionClp) : '',
  promocionTexto: p.promocionTexto ?? '',
  activo: p.activo,
});

function FormularioProducto({ producto, onCerrar, onGuardado }) {
  const [form, setForm] = useState(producto ? desdeProducto(producto) : NUEVO);
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const poner = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function guardar(e) {
    e.preventDefault();
    setErrores({});
    setErrorGeneral('');
    setEnviando(true);
    const cuerpo = {
      nombre: form.nombre,
      descripcion: form.descripcion,
      tipo: form.tipo,
      precioClp: Number(form.precioClp),
      precioPromocionClp: form.conPromocion ? Number(form.precioPromocionClp) : null,
      promocionTexto: form.conPromocion ? form.promocionTexto : null,
      activo: form.activo,
    };
    try {
      if (producto) await api.patch(`/productos/${producto.id}`, cuerpo);
      else await api.post('/productos', cuerpo);
      onGuardado(producto ? 'Producto actualizado.' : 'Producto creado.');
    } catch (err) {
      if (err.detalle) setErrores(Object.fromEntries(err.detalle.map((d) => [d.campo, d.mensaje])));
      else setErrorGeneral(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Panel titulo={producto ? 'Editar producto' : 'Nuevo producto'} subtitulo="Se publica en la tienda de los clientes" onCerrar={onCerrar}>
      <form onSubmit={guardar} className="space-y-4">
        <Campo etiqueta="Nombre" error={errores.nombre}>
          <input required value={form.nombre} onChange={poner('nombre')} maxLength={80} className={claseInput} />
        </Campo>
        <Campo etiqueta="Tipo">
          <select value={form.tipo} onChange={poner('tipo')} className={claseInput}>
            <option value="equipo">Equipo</option>
            <option value="servicio">Servicio o plan</option>
          </select>
        </Campo>
        <Campo etiqueta="Descripción" error={errores.descripcion}>
          <textarea required rows={3} value={form.descripcion} onChange={poner('descripcion')} maxLength={300} className={claseInput} />
        </Campo>
        <Campo etiqueta="Precio normal (CLP)" error={errores.precioClp}>
          <input
            required
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={form.precioClp}
            onChange={poner('precioClp')}
            className={claseInput}
          />
        </Campo>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={form.conPromocion} onChange={poner('conPromocion')} className="size-4" />
          Tiene promoción
        </label>
        {form.conPromocion && (
          <div className="space-y-4 rounded-lg bg-niebla-50 p-4">
            <Campo etiqueta="Precio de promoción (CLP)" ayuda="Debe ser menor que el precio normal." error={errores.precioPromocionClp}>
              <input
                required
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={form.precioPromocionClp}
                onChange={poner('precioPromocionClp')}
                className={claseInput}
              />
            </Campo>
            <Campo etiqueta="Texto de la promoción" ayuda="Ejemplo: Promoción de diciembre" error={errores.promocionTexto}>
              <input required value={form.promocionTexto} onChange={poner('promocionTexto')} maxLength={60} className={claseInput} />
            </Campo>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={form.activo} onChange={poner('activo')} className="size-4" />
          Visible en la tienda
        </label>
        {errorGeneral && (
          <p role="alert" className="rounded-lg bg-copihue-50 px-3 py-2 text-sm text-copihue-600">
            {errorGeneral}
          </p>
        )}
        <Boton type="submit" cargando={enviando} className="w-full">
          {producto ? 'Guardar cambios' : 'Crear producto'}
        </Boton>
      </form>
    </Panel>
  );
}

export default function Catalogo() {
  const { datos, cargando, error, recargar } = useCarga(() => api.get('/productos'));
  const [editando, setEditando] = useState(null); // null: cerrado, {}: nuevo, producto: edición
  const [aviso, setAviso] = useState('');

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Catálogo</h1>
          <p className="text-sm text-pizarra-500">Equipos, planes y promociones que ven los clientes en su tienda.</p>
        </div>
        <Boton
          icono={Plus}
          onClick={() => {
            setAviso('');
            setEditando({});
          }}
        >
          Nuevo producto
        </Boton>
      </header>
      {aviso && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-coihue-50 p-4 text-sm text-coihue-600">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden />
          {aviso}
        </p>
      )}
      <section className="rounded-xl border border-niebla-200 bg-white">
        {cargando ? (
          <Cargando />
        ) : error ? (
          <ErrorCaja mensaje={error} reintentar={recargar} />
        ) : datos.productos.length === 0 ? (
          <Vacio icono={Tags} titulo="El catálogo está vacío" texto="Crea el primer producto para que los clientes puedan pedirlo." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs text-pizarra-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Producto</th>
                  <th className="px-3 py-3 font-semibold">Tipo</th>
                  <th className="px-3 py-3 text-right font-semibold">Precio</th>
                  <th className="px-3 py-3 font-semibold">Promoción</th>
                  <th className="px-5 py-3 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-niebla-100">
                {datos.productos.map((p) => (
                  <tr key={p.id} className="cursor-pointer hover:bg-niebla-50" onClick={() => setEditando(p)}>
                    <td className="px-5 py-3">
                      <button
                        className="font-semibold text-lago-700 hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditando(p);
                        }}
                      >
                        {p.nombre}
                      </button>
                    </td>
                    <td className="px-3 py-3">{TIPOS_PRODUCTO[p.tipo]}</td>
                    <td className="px-3 py-3 text-right font-semibold cifras">{peso(p.precioFinalClp)}</td>
                    <td className="px-3 py-3 text-pizarra-700">
                      {p.promocionTexto ? `${p.promocionTexto} (antes ${peso(p.precioClp)})` : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <Insignia tono={p.activo ? 'verde' : 'gris'}>{p.activo ? 'Visible' : 'Oculto'}</Insignia>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editando && (
        <FormularioProducto
          producto={editando.id ? editando : null}
          onCerrar={() => setEditando(null)}
          onGuardado={async (mensaje) => {
            setEditando(null);
            setAviso(mensaje);
            await recargar();
          }}
        />
      )}
    </div>
  );
}
