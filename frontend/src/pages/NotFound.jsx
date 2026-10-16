import { Link } from 'react-router';
import { LogoMark } from '../components/Logo.jsx';
import '../styles/app.css';

export default function NotFound() {
  return (
    <>
      <title>Página no encontrada · SACSEVI</title>
      <div className="app-page">
        <div className="container narrow not-found">
          <LogoMark size={72} />
          <h1>Esta página no existe</h1>
          <p>Puede que el enlace esté mal escrito o que la página se haya movido.</p>
          <div className="not-found__actions">
            <Link className="btn btn--primary" to="/">
              Ir al inicio
            </Link>
            <Link className="btn btn--outline" to="/app">
              Mis videos
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
