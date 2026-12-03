// Indicadores del panel del administrador.
import * as repo from './resumen.repositorio.js';

export async function obtenerResumen() {
  const [indicadores, proximasVisitas] = await Promise.all([repo.indicadores(), repo.proximasVisitas()]);
  return { indicadores, proximasVisitas };
}
