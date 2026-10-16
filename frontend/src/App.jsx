import { lazy } from 'react';
import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout.jsx';
import { RequireAuth } from './auth/RequireAuth.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Privacy from './pages/Privacy.jsx';
import NotFound from './pages/NotFound.jsx';

// Las páginas públicas van en el bundle principal (se pueden abrir directo desde un enlace);
// las del panel privado se cargan bajo demanda.
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const VideoPage = lazy(() => import('./pages/VideoPage.jsx'));
const Account = lazy(() => import('./pages/Account.jsx'));

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="ingresar" element={<Login />} />
        <Route path="registro" element={<Register />} />
        <Route path="privacidad" element={<Privacy />} />
        <Route
          path="app"
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        />
        <Route
          path="app/videos/:id"
          element={
            <RequireAuth>
              <VideoPage />
            </RequireAuth>
          }
        />
        <Route
          path="app/cuenta"
          element={
            <RequireAuth>
              <Account />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
