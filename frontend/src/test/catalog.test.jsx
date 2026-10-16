import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const videos = [
  { id: 'v1', titulo: 'Seguridad vial en contexto', modulo: 'Módulo 1', duracion_segundos: 20, miniatura_url: null, acceso: 'general' },
  { id: 'v2', titulo: 'Manejo preventivo', modulo: 'Módulo 2', duracion_segundos: 20, miniatura_url: null, acceso: 'general' },
  { id: 'v3', titulo: 'Gestión de riesgos viales', modulo: 'Módulo 6', duracion_segundos: 20, miniatura_url: null, acceso: 'restringido' },
];

const activo = {
  tiene_acceso: true,
  motivo: 'acceso_activo',
  dias_restantes: 90,
  fecha_expiracion: '2027-01-13T12:00:00Z',
  rol: 'usuario',
};
const vencido = {
  tiene_acceso: false,
  motivo: 'acceso_expirado',
  dias_restantes: 0,
  fecha_expiracion: '2026-10-05T12:00:00Z',
  rol: 'usuario',
};

const api = vi.hoisted(() => ({ access: vi.fn(), videos: vi.fn(), videoAccess: vi.fn() }));
vi.mock('../api/client.js', () => ({ api, API_URL: '/api' }));
vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: () => ({ user: { nombre: 'Ana Pérez' }, clearSession: vi.fn() }) }));

const { loadCatalog, clearCatalogCache } = await import('../hooks/useCatalog.js');
const { default: Dashboard } = await import('../pages/Dashboard.jsx');

function mockApi({ acceso, permitidos }) {
  api.access.mockResolvedValue(acceso);
  api.videos.mockResolvedValue({ videos });
  api.videoAccess.mockImplementation(async (id) => {
    if (!acceso.tiene_acceso) return { video_id: id, ...acceso };
    const ok = permitidos.includes(id);
    return { video_id: id, ...acceso, tiene_acceso: ok, motivo: ok ? 'acceso_activo' : 'permiso_requerido' };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  clearCatalogCache();
});

describe('loadCatalog', () => {
  it('consulta el acceso de cada video y devuelve solo los disponibles', async () => {
    mockApi({ acceso: activo, permitidos: ['v1', 'v2'] });
    const r = await loadCatalog();
    expect(api.videoAccess).toHaveBeenCalledTimes(3);
    expect(r.disponibles.map((v) => v.id)).toEqual(['v1', 'v2']);
    expect(r.ocultos).toBe(1);
    expect(r.requierenPermiso).toBe(1);
  });

  it('si falla el chequeo de un video, ese video queda oculto', async () => {
    mockApi({ acceso: activo, permitidos: ['v1', 'v2', 'v3'] });
    api.videoAccess.mockImplementationOnce(async () => {
      throw new Error('falló');
    });
    const r = await loadCatalog();
    expect(r.disponibles).toHaveLength(2);
  });
});

describe('Dashboard', () => {
  const renderDashboard = () =>
    render(
      <MemoryRouter initialEntries={['/app']}>
        <Dashboard />
      </MemoryRouter>,
    );

  it('muestra los videos disponibles, oculta el restringido y avisa cuándo vence', async () => {
    mockApi({ acceso: activo, permitidos: ['v1', 'v2'] });
    renderDashboard();
    expect(await screen.findByText('Seguridad vial en contexto')).toBeInTheDocument();
    expect(screen.getByText('Manejo preventivo')).toBeInTheDocument();
    expect(screen.queryByText('Gestión de riesgos viales')).not.toBeInTheDocument();
    expect(screen.getByText(/13 de enero de 2027/)).toBeInTheDocument();
    expect(screen.getByText(/1 contenido adicional/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Hola, Ana/ })).toBeInTheDocument();
  });

  it('con el acceso vencido no muestra videos e indica cómo renovar', async () => {
    mockApi({ acceso: vencido, permitidos: [] });
    renderDashboard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu acceso a los videos venció');
    expect(screen.queryByText('Seguridad vial en contexto')).not.toBeInTheDocument();
    expect(screen.getByText(/no están disponibles porque tu acceso no está vigente/)).toBeInTheDocument();
  });
});
