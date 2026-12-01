import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

vi.mock('../api/client.js', () => ({
  api: { panel: { asignacionBunny: vi.fn(), aplicarAsignacion: vi.fn(), publicarListos: vi.fn() } },
}));
const { api } = await import('../api/client.js');
const { default: AsignarVideos } = await import('../pages/panel/AsignarVideos.jsx');

const guid = (n) => `aaaaaaaa-bbbb-cccc-dddd-${String(n).padStart(12, '0')}`;
const datos = {
  videos: [
    { bunny_id: guid(1), titulo: '01 Introducción.mp4', estado: 'listo', duracion_segundos: 120, miniatura_url: '', modulo: null },
    { bunny_id: guid(2), titulo: '02 Vía pública.mp4', estado: 'listo', duracion_segundos: 95, miniatura_url: '', modulo: null },
    { bunny_id: guid(3), titulo: '12 Estacionamiento.mp4', estado: 'procesando', duracion_segundos: 0, miniatura_url: '', modulo: null },
  ],
  modulos: [
    { id: 'm1', orden: 1, titulo: 'Introducción', video: { proveedor: 'ninguno', bunny_id: null } },
    { id: 'm2', orden: 2, titulo: 'Vía pública', video: { proveedor: 'ninguno', bunny_id: null } },
  ],
  propuesta: [
    { bunny_id: guid(1), accion: 'asignar', modulo_id: 'm1', motivo: 'titulo' },
    { bunny_id: guid(2), accion: 'asignar', modulo_id: 'm2', motivo: 'titulo' },
    { bunny_id: guid(3), accion: 'crear', titulo: 'Estacionamiento', motivo: 'nuevo' },
  ],
};

describe('Asignar videos de Bunny', () => {
  it('muestra la propuesta, evita módulos repetidos, aplica y publica los listos', async () => {
    const user = userEvent.setup();
    api.panel.asignacionBunny.mockResolvedValue(datos);
    api.panel.aplicarAsignacion.mockResolvedValue({ asignados: 3, creados: 1, omitidos: 0 });
    api.panel.publicarListos.mockResolvedValue({ publicados: 2 });
    render(
      <MemoryRouter>
        <AsignarVideos />
      </MemoryRouter>,
    );

    const intro = await screen.findByRole('combobox', { name: 'Módulo para «01 Introducción.mp4»' });
    expect(intro).toHaveValue('m1');
    expect(screen.getByRole('combobox', { name: 'Módulo para «12 Estacionamiento.mp4»' })).toHaveValue('crear');
    expect(screen.getByRole('textbox', { name: /módulo nuevo para «12 Estacionamiento.mp4»/ })).toHaveValue('Estacionamiento');
    expect(screen.getByText(/2 a módulos existentes/)).toBeInTheDocument();

    // El mismo módulo para dos videos: no se puede aplicar.
    const via = screen.getByRole('combobox', { name: 'Módulo para «02 Vía pública.mp4»' });
    await user.selectOptions(via, 'm1');
    expect(screen.getAllByText('Este módulo está elegido para más de un video.')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Aplicar asignación/ })).toBeDisabled();
    await user.selectOptions(via, 'm2');

    await user.click(screen.getByRole('button', { name: /Aplicar asignación/ }));
    expect(api.panel.aplicarAsignacion).toHaveBeenCalledWith([
      { accion: 'asignar', bunny_id: guid(1), modulo_id: 'm1' },
      { accion: 'asignar', bunny_id: guid(2), modulo_id: 'm2' },
      { accion: 'crear', bunny_id: guid(3), titulo: 'Estacionamiento' },
    ]);
    const ok = await screen.findByText(/Listo: 3 videos asignados y 1 módulo nuevo/);
    await user.click(within(ok.closest('.alert')).getByRole('button', { name: /Publicar los listos/ }));
    expect(api.panel.publicarListos).toHaveBeenCalled();
    expect(await screen.findByText(/Se publicaron 2 módulos/)).toBeInTheDocument();
  });
});
