import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { Alert } from './Alert.jsx';
import { Icon } from './Icon.jsx';
import { Spinner } from './PageLoader.jsx';

/**
 * Evaluación del módulo. Las respuestas se corrigen en la API: si no se aprueba, solo se marca
 * qué preguntas estuvieron mal; al aprobar se muestran la opción correcta y la explicación.
 */
export function Quiz({ modulo, onResult }) {
  const [respuestas, setRespuestas] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState(null);
  // Cada respuesta de la API lleva el foco al resultado: se anuncia y el teclado sigue desde ahí
  // (el botón de enviar se deshabilita o desaparece y si no el foco se perdería).
  const [intento, setIntento] = useState(0);
  const resultadoRef = useRef(null);

  useEffect(() => {
    setRespuestas({});
    setResultado(null);
    setError(null);
  }, [modulo.id]);

  useEffect(() => {
    if (intento) resultadoRef.current?.focus();
  }, [intento]);

  const porPregunta = useMemo(() => new Map((resultado?.resultados ?? []).map((r) => [r.pregunta, r])), [resultado]);
  const completas = modulo.preguntas.every((p) => respuestas[p.id]);
  const aprobado = resultado?.aprobado;

  const elegir = (preguntaId, opcionId) => {
    if (aprobado) return;
    setRespuestas((r) => ({ ...r, [preguntaId]: opcionId }));
    // Al cambiar una respuesta, se borra la marca de error de esa pregunta.
    if (resultado && !resultado.aprobado) {
      setResultado((res) => ({ ...res, resultados: res.resultados.filter((x) => x.pregunta !== preguntaId) }));
    }
  };

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const res = await api.evaluacion(
        modulo.id,
        modulo.preguntas.map((p) => ({ pregunta: p.id, opcion: respuestas[p.id] })),
      );
      setResultado(res);
      setIntento((n) => n + 1);
      if (!res.aprobado) {
        // Se borran las respuestas incorrectas para volver a elegir.
        const mal = new Set(res.resultados.filter((r) => !r.correcta).map((r) => r.pregunta));
        setRespuestas((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !mal.has(k))));
      }
      onResult?.(res);
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="quiz" onSubmit={enviar} aria-labelledby="quiz-title">
      <header className="quiz__head">
        <h2 id="quiz-title">Evaluación del módulo</h2>
        <p>
          {modulo.minimo_aprobacion >= 100
            ? 'Para avanzar al módulo siguiente tenés que responder bien todas las preguntas.'
            : `Para avanzar necesitás al menos ${modulo.minimo_aprobacion} % de respuestas correctas.`}{' '}
          Podés intentarlo las veces que necesites.
        </p>
      </header>

      {resultado ? (
        <div ref={resultadoRef} tabIndex={-1} className="quiz__result">
          <Alert
            tone={aprobado ? 'success' : 'warning'}
            title={aprobado ? '¡Aprobaste el módulo!' : `Respondiste bien ${resultado.aciertos} de ${resultado.total}`}
          >
            {aprobado
              ? resultado.siguiente
                ? 'Ya se habilitó el módulo siguiente. Abajo tenés las explicaciones de cada respuesta.'
                : 'Era el último módulo del curso.'
              : 'Revisá las preguntas marcadas y volvé a intentarlo. Si hace falta, mirá de nuevo el video.'}
          </Alert>
        </div>
      ) : null}

      <ol className="quiz__list">
        {modulo.preguntas.map((p, i) => {
          const r = porPregunta.get(p.id);
          const estado = r ? (r.correcta ? 'ok' : 'mal') : '';
          return (
            <li key={p.id} className={`question ${estado ? `question--${estado}` : ''}`}>
              <fieldset>
                <legend>
                  <span className="question__num">{i + 1}</span> {p.enunciado}
                </legend>
                <div className="question__options">
                  {p.opciones.map((o, n) => {
                    const elegida = respuestas[p.id] === o.id;
                    const esCorrecta = aprobado && r?.opcion_correcta === o.id;
                    return (
                      <label key={o.id} className={`option ${elegida ? 'option--selected' : ''} ${esCorrecta ? 'option--correct' : ''}`}>
                        <input
                          type="radio"
                          name={`pregunta-${p.id}`}
                          value={o.id}
                          checked={elegida}
                          onChange={() => elegir(p.id, o.id)}
                          disabled={aprobado || enviando}
                        />
                        <span className="option__num" aria-hidden="true">
                          {n + 1}
                        </span>
                        <span className="option__text">{o.texto}</span>
                        {esCorrecta ? <Icon name="checkCircle" size={18} className="option__mark" /> : null}
                      </label>
                    );
                  })}
                </div>
                {r && !r.correcta && !aprobado ? (
                  <p className="question__feedback question__feedback--mal">
                    <Icon name="xCircle" size={18} /> Esta respuesta no es correcta.
                  </p>
                ) : null}
                {aprobado && r?.explicacion ? (
                  <p className="question__feedback">
                    <Icon name="info" size={18} /> {r.explicacion}
                  </p>
                ) : null}
              </fieldset>
            </li>
          );
        })}
      </ol>

      {error ? (
        <Alert tone="danger" title="No pudimos enviar tus respuestas">
          {error.message}
        </Alert>
      ) : null}

      {!aprobado ? (
        <div className="quiz__actions">
          <button type="submit" className="btn btn--primary btn--lg" disabled={!completas || enviando}>
            {enviando ? <Spinner /> : <Icon name="check" />} {resultado ? 'Volver a enviar' : 'Enviar respuestas'}
          </button>
          {!completas ? <span className="quiz__hint">Respondé todas las preguntas para enviar.</span> : null}
        </div>
      ) : null}
    </form>
  );
}
