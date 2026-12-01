import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';

const CADA_SEGUNDOS = 15;

/**
 * Informa a la API cuánto se vio del video (cada ~15 s de reproducción, al pausar y al terminar).
 * La API valida el avance contra el tiempo real y avisa cuando el video cuenta como visto.
 * `avance` es lo que la API tiene registrado (posición máxima y duración, en segundos).
 */
export function useWatchProgress(moduloId, { inicialVisto = false, inicialPosicion = 0, duracion = 0, onVisto } = {}) {
  const [visto, setVisto] = useState(inicialVisto);
  const vistoRef = useRef(inicialVisto);
  const [avance, setAvance] = useState({ posicion_max: inicialPosicion, duracion });
  const estado = useRef({ posicion: 0, duracion: 0, enviado: 0, enviando: false, pendiente: false });
  const onVistoRef = useRef(onVisto);
  onVistoRef.current = onVisto;

  useEffect(() => {
    vistoRef.current = inicialVisto;
    setVisto(inicialVisto);
  }, [moduloId, inicialVisto]);

  useEffect(() => {
    setAvance({ posicion_max: inicialPosicion, duracion });
  }, [moduloId, inicialPosicion, duracion]);

  useEffect(() => {
    estado.current = { posicion: 0, duracion: 0, enviado: 0, enviando: false, pendiente: false };
  }, [moduloId]);

  const enviar = useCallback(
    async (forzar) => {
      const s = estado.current;
      if (s.enviando) {
        s.pendiente = s.pendiente || forzar;
        return;
      }
      if (!forzar && s.posicion - s.enviado < CADA_SEGUNDOS) return;
      s.enviando = true;
      try {
        const r = await api.progreso(moduloId, { posicion: Math.floor(s.posicion), duracion: Math.round(s.duracion) });
        s.enviado = s.posicion;
        if (r) setAvance({ posicion_max: r.posicion_max, duracion: r.duracion });
        if (r?.video_visto && !vistoRef.current) {
          vistoRef.current = true;
          setVisto(true);
          onVistoRef.current?.();
        }
      } catch {
        // Sin conexión: se vuelve a intentar con el próximo aviso del reproductor.
      } finally {
        s.enviando = false;
        if (s.pendiente) {
          s.pendiente = false;
          enviar(true);
        }
      }
    },
    [moduloId],
  );

  const report = useCallback(
    ({ posicion, duracion: total, ended, pause }) => {
      const s = estado.current;
      if (Number.isFinite(total) && total > 0) s.duracion = total;
      if (Number.isFinite(posicion)) s.posicion = Math.max(0, posicion);
      if (ended && s.duracion) s.posicion = s.duracion;
      enviar(Boolean(ended || pause));
    },
    [enviar],
  );

  const porcentaje = avance.duracion > 0 ? Math.min(100, Math.round((avance.posicion_max / avance.duracion) * 100)) : 0;
  return { visto, avance, porcentaje, report };
}
