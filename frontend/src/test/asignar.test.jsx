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
  curso: { id: 'c1', slug: 'curso', titulo: 'Capacitación en Manejo Preventivo', publicado: true },
  cursos: [
    { id: 'c1', slug: 'curso', titulo: 'Capacitación en Manejo Preventivo', publicado: true },
    { id: 'c2', slug: 'defensivo', titulo: 'Manejo defensivo', publicado: false },
  ],
  videos: [
    { bunny_id: guid(1), titulo: '01 Introducción.mp4', estado: 'listo', duracion_segundos: 120, miniatura_url: '', modulo: null },
    { bunny_id: guid(2), titulo: '02 Vía pública.mp4', estado: 'listo', duracion_segundos: 95, miniatura_url: '', modulo: null },
    { bunny_id: guid(3), titulo: '12 Estacionamiento.mp4', estado: 'procesando', duracion_segundos: 0, miniatura_url: '', modulo: null },
    {
      bunny_id: guid(4),
      titulo: '01 Defensivo.mp4',
      estado: 'listo',
      duracion_segundos: 80,
      miniatura_url: '',
      modulo: { id: 'd1', orden: 1, titulo: 'Defensivo', curso: { id: 'c2', titulo: 'Manejo defensivo' }, en_este_curso: false },
    },
  ],
  modulos: [
    { id: 'm1', orden: 1, titulo: 'Introducción', video: { proveedor: 'ninguno', bunny_id: null } },
    { id: 'm2', orden: 2, titulo: 'Vía pública', video: { proveedor: 'ninguno', bunny_id: null } },
  ],
  propuesta: [
    { bunny_id: guid(1), accion: 'asignar', modulo_id: 'm1', motivo: 'titulo' },
    { bunny_id: guid(2), accion: 'asignar', modulo_id: 'm2', motivo: 'titulo' },
    { bunny_id: guid(3), accion: 'crear', titulo: 'Estacionamiento', motivo: 'nuevo' },
    { bunny_id: guid(4), accion: 'ninguna', motivo: 'otro_curso' },
  ],
};

describe('Asignar videos de Bunny', () => {
  it('muestra la propuesta, evita módulos repetidos, aplica y publica los listos', async () => {
    const user = userEvent.setup();
    api.panel.asignacionBunny.mockResolvedValue(datos);
    api.panel.aplicarAsignacion.mockResolvedValue({ asignados: 3, creados: 1, omitidos: 0 });
    api.panel.publicarListos.mockResolvedValue({ publicados: 2 });
    render(
      <MemoryRouter initialEntries={['/panel/modulos/asignar-videos?curso=c1']}>
        <AsignarVideos />
      </MemoryRouter>,
    );

    const intro = await screen.findByRole('combobox', { name: 'Módulo para «01 Introducción.mp4»' });
    expect(intro).toHaveValue('m1');
    expect(screen.getByRole('combobox', { name: 'Módulo para «12 Estacionamiento.mp4»' })).toHaveValue('crear');
    expect(screen.getByRole('textbox', { name: /módulo nuevo para «12 Estacionamiento.mp4»/ })).toHaveValue('Estacionamiento');
    expect(api.panel.asignacionBunny).toHaveBeenCalledWith({ curso: 'c1' }, expect.anything());
    expect(screen.getByText(/2 a módulos existentes/)).toBeInTheDocument();
    // El video que ya está en otro curso se deja donde está.
    expect(screen.getByRole('combobox', { name: 'Módulo para «01 Defensivo.mp4»' })).toHaveValue('ninguna');
    expect(screen.getByText('En «Manejo defensivo», módulo 1.')).toBeInTheDocument();
    expect(screen.getByText('1 en otros cursos')).toBeInTheDocument();

    // El mismo módulo para dos videos: no se puede aplicar.
    const via = screen.getByRole('combobox', { name: 'Módulo para «02 Vía pública.mp4»' });
    await user.selectOptions(via, 'm1');
    expect(screen.getAllByText('Este módulo está elegido para más de un video.')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Aplicar asignación/ })).toBeDisabled();
    await user.selectOptions(via, 'm2');

    await user.click(screen.getByRole('button', { name: /Aplicar asignación/ }));
    expect(api.panel.aplicarAsignacion).toHaveBeenCalledWith('c1', [
      { accion: 'asignar', bunny_id: guid(1), modulo_id: 'm1' },
      { accion: 'asignar', bunny_id: guid(2), modulo_id: 'm2' },
      { accion: 'crear', bunny_id: guid(3), titulo: 'Estacionamiento' },
      { accion: 'ninguna', bunny_id: guid(4) },
    ]);
    const ok = await screen.findByText(/Listo: 3 videos asignados y 1 módulo nuevo/);
    await user.click(within(ok.closest('.alert')).getByRole('button', { name: /Publicar los listos/ }));
    expect(api.panel.publicarListos).toHaveBeenCalledWith('c1');
    expect(await screen.findByText(/Se publicaron 2 módulos/)).toBeInTheDocument();
  });
});
