import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';

vi.mock('../api/client.js', () => ({ api: { progreso: vi.fn() } }));
const { api } = await import('../api/client.js');
const { VideoPlayer } = await import('../components/VideoPlayer.jsx');
const { useWatchProgress } = await import('../hooks/useWatchProgress.js');

const ORIGEN = 'https://player.mediadelivery.net';
const SRC = `${ORIGEN}/embed/123/abc?token=x&expires=1`;

function mensaje(iframe, data, origin = ORIGEN) {
  window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data), origin, source: iframe.contentWindow }));
}

describe('Reproductor de Bunny (protocolo player.js)', () => {
  it('se suscribe a los eventos al recibir «ready» e informa el avance', () => {
    const onTime = vi.fn();
    render(<VideoPlayer reproduccion={{ tipo: 'bunny', embed_url: SRC }} title="Video 1" onTime={onTime} />);
    const iframe = screen.getByTitle('Video 1');
    expect(iframe).toHaveAttribute('src', SRC);
    const post = vi.spyOn(iframe.contentWindow, 'postMessage');

    act(() => mensaje(iframe, { context: 'player.js', event: 'ready', value: { events: ['timeupdate'] } }));
    const enviados = post.mock.calls.map(([data, origin]) => ({ ...JSON.parse(data), origin }));
    expect(enviados.map((m) => m.value)).toEqual(['timeupdate', 'pause', 'ended']);
    expect(enviados.every((m) => m.method === 'addEventListener' && m.context === 'player.js' && m.origin === ORIGEN)).toBe(true);

    act(() => mensaje(iframe, { context: 'player.js', event: 'timeupdate', value: { seconds: 31.5, duration: 600 } }));
    expect(onTime).toHaveBeenLastCalledWith({ posicion: 31.5, duracion: 600 });

    act(() => mensaje(iframe, { context: 'player.js', event: 'ended' }));
    expect(onTime).toHaveBeenLastCalledWith({ posicion: 31.5, duracion: 600, ended: true });
  });

  it('ignora mensajes de otros orígenes o de otras ventanas', () => {
    const onTime = vi.fn();
    render(<VideoPlayer reproduccion={{ tipo: 'bunny', embed_url: SRC }} title="Video 1" onTime={onTime} />);
    const iframe = screen.getByTitle('Video 1');
    act(() =>
      mensaje(iframe, { context: 'player.js', event: 'timeupdate', value: { seconds: 500, duration: 600 } }, 'https://evil.example'),
    );
    act(() =>
      window.dispatchEvent(
        new MessageEvent('message', {
          data: JSON.stringify({ context: 'player.js', event: 'timeupdate', value: { seconds: 500, duration: 600 } }),
          origin: ORIGEN,
          source: window,
        }),
      ),
    );
    expect(onTime).not.toHaveBeenCalled();
  });

  it('videos locales: usa las fuentes firmadas', () => {
    const { container } = render(
      <VideoPlayer
        reproduccion={{ tipo: 'local', fuentes: [{ url: '/api/modulos/1/stream/0?token=t', tipo: 'video/mp4' }], expira_en: 'x' }}
        title="Video 2"
      />,
    );
    expect(container.querySelector('source')).toHaveAttribute('src', '/api/modulos/1/stream/0?token=t');
  });
});

describe('useWatchProgress', () => {
  let hook;
  function Harness(props) {
    hook = useWatchProgress('m1', props);
    return null;
  }

  beforeEach(() => {
    api.progreso.mockReset();
    api.progreso.mockImplementation(async (_id, { posicion, duracion }) => ({
      posicion_max: posicion,
      duracion,
      video_visto: posicion >= 90,
    }));
  });
  afterEach(() => vi.restoreAllMocks());

  it('informa cada 15 s de video, al pausar y al terminar; avisa una sola vez cuando cuenta como visto', async () => {
    const onVisto = vi.fn();
    render(<Harness duracion={100} onVisto={onVisto} />);

    await act(async () => hook.report({ posicion: 5, duracion: 100 }));
    await act(async () => hook.report({ posicion: 14, duracion: 100 }));
    expect(api.progreso).not.toHaveBeenCalled();

    await act(async () => hook.report({ posicion: 15.4, duracion: 100 }));
    expect(api.progreso).toHaveBeenLastCalledWith('m1', { posicion: 15, duracion: 100 });

    await act(async () => hook.report({ posicion: 20, duracion: 100, pause: true }));
    expect(api.progreso).toHaveBeenCalledTimes(2);
    expect(hook.porcentaje).toBe(20);

    await act(async () => hook.report({ posicion: 99, duracion: 100, ended: true }));
    expect(api.progreso).toHaveBeenLastCalledWith('m1', { posicion: 100, duracion: 100 });
    expect(hook.visto).toBe(true);
    expect(onVisto).toHaveBeenCalledTimes(1);

    await act(async () => hook.report({ posicion: 100, duracion: 100, ended: true }));
    expect(onVisto).toHaveBeenCalledTimes(1);
  });
});
