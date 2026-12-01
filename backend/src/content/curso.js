// Contenido del curso: módulos (uno por video) y sus preguntas de evaluación. No incluye los videos.
//
// - Con SEED_ON_START=true, si la base no tiene módulos, se carga al iniciar la API.
// - `npm run curso:importar` crea los módulos que falten (por slug); con `-- --actualizar` además
//   actualiza títulos y preguntas de los existentes, sin tocar su video ni su publicación.
//
// Los módulos se crean en borrador. Desde el panel se sube el video de cada uno y se publica.
// Las opciones se muestran numeradas y en este orden («Las respuestas 1 y 3…» depende de él).
// Un módulo sin preguntas no tiene evaluación: se aprueba al terminar de ver el video.

/** Pregunta con la opción correcta indicada por su posición (desde 0). */
function pregunta(enunciado, opciones, correcta, explicacion = '') {
  return { enunciado, explicacion, opciones: opciones.map((texto, i) => ({ texto, correcta: i === correcta })) };
}

const TEORICO = 'Teórico';

export const CURSO = [
  {
    slug: 'teorico-01-introduccion',
    seccion: TEORICO,
    titulo: 'Introducción',
    preguntas: [
      pregunta(
        '¿Cuál es la norma que establece las bases de la circulación vial en Uruguay?',
        ['Guía nacional de conducción', 'Ley 18.191', 'Reglamento Nacional de Circulación Vial'],
        2,
      ),
    ],
  },
  {
    // La evaluación de «Vía pública» y «Conductores» va al final del módulo 3.
    slug: 'teorico-02-via-publica',
    seccion: TEORICO,
    titulo: 'Vía pública',
    preguntas: [],
  },
  {
    slug: 'teorico-03-conductores',
    seccion: TEORICO,
    titulo: 'Conductores',
    preguntas: [pregunta('¿Cuál de los siguientes espacios no pertenece a la vía pública?', ['Calzada', 'Garaje', 'Acera', 'Berma'], 1)],
  },
  {
    slug: 'teorico-04-obligaciones-y-principios',
    seccion: TEORICO,
    titulo: 'Obligaciones y principios',
    preguntas: [pregunta('¿Cuántos son los principios rectores del tránsito?', ['Cuatro', 'Cinco', 'Siete'], 0)],
  },
  {
    // La evaluación de «Vehículos» y «Dimensiones» va al final del módulo 6.
    slug: 'teorico-05-vehiculos',
    seccion: TEORICO,
    titulo: 'Vehículos',
    preguntas: [],
  },
  {
    slug: 'teorico-06-dimensiones',
    seccion: TEORICO,
    titulo: 'Dimensiones',
    preguntas: [pregunta('Un conductor solo podrá manejar aquel vehículo que esté a su nombre.', ['Verdadero', 'Falso'], 1)],
  },
  {
    slug: 'teorico-07-luces',
    seccion: TEORICO,
    titulo: 'Luces',
    preguntas: [
      pregunta(
        '¿Cuáles son las luces obligatorias por reglamento para circular en la vía pública?',
        ['Posición / Cortas / Largas', 'Bajas / Freno / Señalero', 'Posición / Antiniebla / Gálibo', 'Rojo / Blanco / Ámbar'],
        0,
      ),
    ],
  },
  {
    slug: 'teorico-08-frenos',
    seccion: TEORICO,
    titulo: 'Frenos',
    preguntas: [
      pregunta(
        'El Reglamento Nacional de Circulación Vial (1984) establece que los frenos del vehículo deben:',
        ['Detener en 12 m a un vehículo que viaja a 40 km/h', 'Contar con frenos ABS', 'Las dos respuestas anteriores son correctas'],
        0,
      ),
    ],
  },
  {
    slug: 'teorico-09-aparatos-acusticos',
    seccion: TEORICO,
    titulo: 'Aparatos acústicos',
    preguntas: [
      pregunta(
        '¿En qué situaciones no está permitido el uso de la bocina?',
        [
          'Evitar siniestros',
          'Circulación en emergencia',
          'Adelantamiento en zona rural',
          'Circulando detrás de una ambulancia',
          'Las respuestas 1 y 4 son correctas',
        ],
        3,
      ),
    ],
  },
  {
    slug: 'teorico-10-otros-elementos',
    seccion: TEORICO,
    titulo: 'De los otros elementos',
    preguntas: [
      pregunta(
        '¿Cuáles de estos elementos no son obligatorios según la normativa vigente?',
        ['Espejo derecho', 'Parabrisas', 'Antena de radio', 'Bocina', 'Apoyacabezas', 'Las respuestas 1 y 3 son las correctas'],
        5,
      ),
    ],
  },
  {
    slug: 'teorico-11-adelantamientos',
    seccion: TEORICO,
    titulo: 'Adelantamientos',
    preguntas: [
      pregunta(
        '¿Qué debo hacer si, viajando a la velocidad máxima permitida, el vehículo de atrás intenta pasarme sobre franja amarilla?',
        [
          'Acelerar para evitar un adelantamiento riesgoso',
          'Aplicar la técnica RSM',
          'Favorecer el adelantamiento',
          'Las respuestas 1 y 3 son correctas',
        ],
        2,
      ),
    ],
  },
];
