import { Navigate, Route, Routes } from 'react-router-dom';
import RutaProtegida, { rutaInicio } from './componentes/RutaProtegida.jsx';
import LayoutAdmin from './componentes/LayoutAdmin.jsx';
import LayoutTecnico from './componentes/LayoutTecnico.jsx';
import LayoutPortal from './componentes/LayoutPortal.jsx';
import { useAuth } from './contexto/AuthContexto.jsx';
import Login from './paginas/Login.jsx';
import Resumen from './paginas/admin/Resumen.jsx';
import Clientes from './paginas/admin/Clientes.jsx';
import FichaCliente from './paginas/admin/FichaCliente.jsx';
import CalendarioAdmin from './paginas/admin/CalendarioAdmin.jsx';
import PagosAdmin from './paginas/admin/Pagos.jsx';
import AgendaTecnico from './paginas/tecnico/AgendaTecnico.jsx';
import Inicio from './paginas/portal/Inicio.jsx';
import Visitas from './paginas/portal/Visitas.jsx';
import NuevaVisita from './paginas/portal/NuevaVisita.jsx';
import Pagos from './paginas/portal/Pagos.jsx';
import Tienda from './paginas/portal/Tienda.jsx';
import MisPedidos from './paginas/portal/Pedidos.jsx';
import PedidosAdmin from './paginas/admin/Pedidos.jsx';
import Catalogo from './paginas/admin/Catalogo.jsx';

function Raiz() {
  const { usuario, cargando } = useAuth();
  if (cargando) return null;
  return <Navigate to={usuario ? rutaInicio(usuario.rol) : '/login'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RutaProtegida roles={['administrador']} />}>
        <Route element={<LayoutAdmin />}>
          <Route path="/admin" element={<Resumen />} />
          <Route path="/admin/clientes" element={<Clientes />} />
          <Route path="/admin/clientes/:id" element={<FichaCliente />} />
          <Route path="/admin/calendario" element={<CalendarioAdmin />} />
          <Route path="/admin/pagos" element={<PagosAdmin />} />
          <Route path="/admin/pedidos" element={<PedidosAdmin />} />
          <Route path="/admin/catalogo" element={<Catalogo />} />
        </Route>
      </Route>
      <Route element={<RutaProtegida roles={['tecnico']} />}>
        <Route element={<LayoutTecnico />}>
          <Route path="/tecnico" element={<AgendaTecnico />} />
        </Route>
      </Route>
      <Route element={<RutaProtegida roles={['cliente']} />}>
        <Route element={<LayoutPortal />}>
          <Route path="/portal" element={<Inicio />} />
          <Route path="/portal/visitas" element={<Visitas />} />
          <Route path="/portal/visitas/nueva" element={<NuevaVisita />} />
          <Route path="/portal/pagos" element={<Pagos />} />
          <Route path="/portal/tienda" element={<Tienda />} />
          <Route path="/portal/pedidos" element={<MisPedidos />} />
        </Route>
      </Route>
      <Route path="*" element={<Raiz />} />
    </Routes>
  );
}
