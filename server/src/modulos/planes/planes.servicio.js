// Catálogo de planes (la administración completa queda para HU-17).
import * as repo from './planes.repositorio.js';

export const listarPlanes = () => repo.listarActivos();
