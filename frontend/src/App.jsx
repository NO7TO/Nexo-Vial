import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout.jsx';
import { RequireAuth } from './auth/RequireAuth.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Olvide from './pages/Olvide.jsx';
import Restablecer from './pages/Restablecer.jsx';
import Privacy from './pages/Privacy.jsx';
import NotFound from './pages/NotFound.jsx';

// Las páginas públicas van en el bundle principal (se pueden abrir directo desde un enlace);
// los cursos y el panel se cargan bajo demanda.
const CursoPublico = lazy(() => import('./pages/CursoPublico.jsx'));
const MisCursos = lazy(() => import('./pages/MisCursos.jsx'));
const Curso = lazy(() => import('./pages/Curso.jsx'));
const Modulo = lazy(() => import('./pages/Modulo.jsx'));
const Pago = lazy(() => import('./pages/Pago.jsx'));
const Account = lazy(() => import('./pages/Account.jsx'));

const PanelLayout = lazy(() => import('./pages/panel/PanelLayout.jsx'));
const PanelResumen = lazy(() => import('./pages/panel/Resumen.jsx'));
const PanelCursos = lazy(() => import('./pages/panel/Cursos.jsx'));
const PanelCursoEditor = lazy(() => import('./pages/panel/CursoEditor.jsx'));
const PanelModulos = lazy(() => import('./pages/panel/Modulos.jsx'));
const PanelModuloEditor = lazy(() => import('./pages/panel/ModuloEditor.jsx'));
const PanelAsignarVideos = lazy(() => import('./pages/panel/AsignarVideos.jsx'));
const PanelAlumnos = lazy(() => import('./pages/panel/Alumnos.jsx'));
const PanelAlumno = lazy(() => import('./pages/panel/Alumno.jsx'));
const PanelUsuarios = lazy(() => import('./pages/panel/Usuarios.jsx'));
const PanelPagos = lazy(() => import('./pages/panel/Pagos.jsx'));

const InstructorAlumnos = lazy(() => import('./pages/instructor/MisAlumnos.jsx'));
const InstructorAnotar = lazy(() => import('./pages/instructor/Anotar.jsx'));
const InstructorCupos = lazy(() => import('./pages/instructor/ComprarCupos.jsx'));
const InstructorAlumno = lazy(() => import('./pages/instructor/Alumno.jsx'));

const STAFF = ['editor', 'admin'];
const INSTRUCTOR = ['instructor'];
const ADMIN = ['admin'];

const privada = (element) => <RequireAuth>{element}</RequireAuth>;
const soloInstructor = (element) => (
  <RequireAuth roles={INSTRUCTOR} fallback="/app">
    {element}
  </RequireAuth>
);
const soloAdmin = (element) => (
  <RequireAuth roles={ADMIN} fallback="/panel">
    {element}
  </RequireAuth>
);

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="ingresar" element={<Login />} />
        <Route path="registro" element={<Register />} />
        <Route path="olvide" element={<Olvide />} />
        <Route path="restablecer" element={<Restablecer />} />
        <Route path="activar" element={<Restablecer activar />} />
        <Route path="privacidad" element={<Privacy />} />
        <Route path="cursos/:slug" element={<CursoPublico />} />

        <Route path="app" element={privada(<MisCursos />)} />
        <Route path="app/cursos/:slug" element={privada(<Curso />)} />
        <Route path="app/modulos/:id" element={privada(<Modulo />)} />
        <Route path="app/pago" element={privada(<Pago />)} />
        <Route path="app/cuenta" element={privada(<Account />)} />

        {/* Instructores (escuelas): compran accesos y anotan a sus alumnos. */}
        <Route path="instructor" element={soloInstructor(<InstructorAlumnos />)} />
        <Route path="instructor/anotar" element={soloInstructor(<InstructorAnotar />)} />
        <Route path="instructor/cupos" element={soloInstructor(<InstructorCupos />)} />
        <Route path="instructor/alumnos/:id" element={soloInstructor(<InstructorAlumno />)} />

        <Route
          path="panel"
          element={
            <RequireAuth roles={STAFF}>
              <PanelLayout />
            </RequireAuth>
          }
        >
          <Route index element={<PanelResumen />} />
          <Route path="cursos" element={soloAdmin(<PanelCursos />)} />
          <Route path="cursos/:id" element={soloAdmin(<PanelCursoEditor />)} />
          <Route path="modulos" element={<PanelModulos />} />
          <Route path="modulos/asignar-videos" element={<PanelAsignarVideos />} />
          <Route path="modulos/:id" element={<PanelModuloEditor />} />
          <Route path="alumnos" element={<PanelAlumnos />} />
          <Route path="alumnos/:id" element={<PanelAlumno />} />
          <Route path="usuarios" element={soloAdmin(<PanelUsuarios />)} />
          <Route path="pagos" element={soloAdmin(<PanelPagos />)} />
          {/* Antes había una sola página de ajustes del curso: ahora cada curso tiene los suyos. */}
          <Route path="ajustes" element={<Navigate to="/panel/cursos" replace />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
