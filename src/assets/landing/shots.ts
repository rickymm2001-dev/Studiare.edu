// Las capturas de la portada. Son pantallas reales de la aplicación con datos de ejemplo, tomadas con la nube simulada.
// Cada pantalla trae dos anchos y cada recorte uno solo, al doble de densidad. Las medidas son las del archivo grande

import clasePcSmall from './clase-pc-960.webp';
import clasePcLarge from './clase-pc-1920.webp';
import repasoPcSmall from './repaso-pc-960.webp';
import repasoPcLarge from './repaso-pc-1920.webp';
import mazosPcSmall from './mazos-pc-960.webp';
import mazosPcLarge from './mazos-pc-1920.webp';
import apuntesPcSmall from './apuntes-pc-960.webp';
import apuntesPcLarge from './apuntes-pc-1920.webp';
import calendarioPcSmall from './calendario-pc-960.webp';
import calendarioPcLarge from './calendario-pc-1920.webp';
import inicioPcSmall from './inicio-pc-960.webp';
import inicioPcLarge from './inicio-pc-1920.webp';
import cuestionarioPcSmall from './cuestionario-pc-960.webp';
import cuestionarioPcLarge from './cuestionario-pc-1920.webp';
import progresoPcSmall from './progreso-pc-960.webp';
import progresoPcLarge from './progreso-pc-1920.webp';
import clasePcOscuroSmall from './clase-pc-oscuro-960.webp';
import clasePcOscuroLarge from './clase-pc-oscuro-1920.webp';
import inicioPcOscuroSmall from './inicio-pc-oscuro-960.webp';
import inicioPcOscuroLarge from './inicio-pc-oscuro-1920.webp';
import claseTabletaSmall from './clase-tableta-800.webp';
import claseTabletaLarge from './clase-tableta-1600.webp';
import claseTabletaOscuroSmall from './clase-tableta-oscuro-800.webp';
import claseTabletaOscuroLarge from './clase-tableta-oscuro-1600.webp';
import claseTelSmall from './clase-tel-390.webp';
import claseTelLarge from './clase-tel-780.webp';
import claseTelOscuroSmall from './clase-tel-oscuro-390.webp';
import claseTelOscuroLarge from './clase-tel-oscuro-780.webp';
import calendarioTelSmall from './calendario-tel-390.webp';
import calendarioTelLarge from './calendario-tel-780.webp';
import inicioTelSmall from './inicio-tel-390.webp';
import inicioTelLarge from './inicio-tel-780.webp';
import corteTemario from './corte-temario.webp';
import corteNotasMinuto from './corte-notas-minuto.webp';
import corteTarjetaDesdeNota from './corte-tarjeta-desde-nota.webp';
import corteRepaso from './corte-repaso.webp';
import corteRepasoTel from './corte-repaso-tel.webp';
import corteCuestionario from './corte-cuestionario.webp';
import corteProgreso from './corte-progreso.webp';
import corteMazos from './corte-mazos.webp';
import corteCalendario from './corte-calendario.webp';
import corteHoy from './corte-hoy.webp';

export const shots = {
  'clase-pc': {
    small: clasePcSmall,
    large: clasePcLarge,
    width: 1920,
    height: 1200,
    alt: 'El visor de Studiare con la clase de Glucólisis. A la izquierda el video, el cuestionario, los materiales y el temario de la unidad. A la derecha las notas por minuto, tres de ellas convertidas en tarjetas.',
  },
  'repaso-pc': {
    small: repasoPcSmall,
    large: repasoPcLarge,
    width: 1920,
    height: 1200,
    alt: 'Una tarjeta de repaso con la respuesta a la vista. Pregunta por la insulina y abajo están los botones Otra vez, Difícil, Bien y Fácil, cada uno con los días que faltan para volver a verla.',
  },
  'mazos-pc': {
    small: mazosPcSmall,
    large: mazosPcLarge,
    width: 1920,
    height: 1200,
    alt: 'La pantalla Repasar. A la izquierda dice que hoy tocan 32 tarjetas y a la derecha están los mazos de Carbohidratos, Enzimas y bioenergética y Fisiología Celular, cada uno con su botón Repasar.',
  },
  'apuntes-pc': {
    small: apuntesPcSmall,
    large: apuntesPcLarge,
    width: 1920,
    height: 1200,
    alt: 'El apunte Regulación de la glucemia, con sus temas en lista y las líneas que ya son tarjetas. A un lado, las ocho tarjetas que salen de ese apunte.',
  },
  'calendario-pc': {
    small: calendarioPcSmall,
    large: calendarioPcLarge,
    width: 1920,
    height: 1200,
    alt: 'El calendario de enero de 2027 con clases, prácticas, seminarios y dos parciales en el color de cada materia, los repasos de cada día y lo que sigue a un lado.',
  },
  'inicio-pc': {
    small: inicioPcSmall,
    large: inicioPcLarge,
    width: 1920,
    height: 1200,
    alt: 'El inicio del alumno. La clase donde se quedó, las 32 tarjetas que le tocan hoy, el avance de sus cursos y una línea de tiempo con lo que sigue.',
  },
  'cuestionario-pc': {
    small: cuestionarioPcSmall,
    large: cuestionarioPcLarge,
    width: 1920,
    height: 1200,
    alt: 'El resultado de un cuestionario de Glucólisis con 80 por ciento, 8 de 10 correctas, y cada falla con la respuesta correcta y su explicación.',
  },
  'progreso-pc': {
    small: progresoPcSmall,
    large: progresoPcLarge,
    width: 1920,
    height: 1200,
    alt: 'La pantalla de progreso con seis días seguidos de estudio, el avance de tres materias y la gráfica de las tarjetas que tocan en los próximos 30 días.',
  },
  'clase-pc-oscuro': {
    small: clasePcOscuroSmall,
    large: clasePcOscuroLarge,
    width: 1920,
    height: 1200,
    alt: 'El visor de Studiare en modo oscuro con la clase de Glucólisis, las notas por minuto y el temario de la unidad.',
  },
  'inicio-pc-oscuro': {
    small: inicioPcOscuroSmall,
    large: inicioPcOscuroLarge,
    width: 1920,
    height: 1200,
    alt: 'El inicio del alumno en modo oscuro, con la clase donde se quedó, el repaso de hoy, el avance de sus cursos y lo que sigue.',
  },
  'clase-tableta': {
    small: claseTabletaSmall,
    large: claseTabletaLarge,
    width: 1600,
    height: 1200,
    alt: 'La clase de Glucólisis en una tableta, con el video a la izquierda y las notas por minuto a la derecha.',
  },
  'clase-tableta-oscuro': {
    small: claseTabletaOscuroSmall,
    large: claseTabletaOscuroLarge,
    width: 1600,
    height: 1200,
    alt: 'La clase de Glucólisis en una tableta y en modo oscuro, con el video a la izquierda y las notas por minuto a la derecha.',
  },
  'clase-tel': {
    small: claseTelSmall,
    large: claseTelLarge,
    width: 780,
    height: 1688,
    alt: 'La clase de Glucólisis en el teléfono, con el video arriba, las notas por minuto en medio y el campo para escribir una nota abajo.',
  },
  'clase-tel-oscuro': {
    small: claseTelOscuroSmall,
    large: claseTelOscuroLarge,
    width: 780,
    height: 1688,
    alt: 'La clase de Glucólisis en el teléfono y en modo oscuro, con el video arriba, las notas por minuto en medio y el campo para escribir una nota abajo.',
  },
  'calendario-tel': {
    small: calendarioTelSmall,
    large: calendarioTelLarge,
    width: 780,
    height: 1688,
    alt: 'El calendario de enero de 2027 en el teléfono, con puntos de color en los días con algo, banderas en los dos parciales y lo de hoy abajo.',
  },
  'inicio-tel': {
    small: inicioTelSmall,
    large: inicioTelLarge,
    width: 780,
    height: 1688,
    alt: 'El inicio del alumno en el teléfono, con los días que faltan para su examen, la clase donde se quedó y el repaso de hoy.',
  },
  'corte-temario': {
    small: corteTemario,
    large: corteTemario,
    width: 949,
    height: 712,
    alt: 'El temario de la unidad con dos de siete clases vistas. Cada clase dice cuánto dura y cuánto se ha visto.',
  },
  'corte-notas-minuto': {
    small: corteNotasMinuto,
    large: corteNotasMinuto,
    width: 968,
    height: 716,
    alt: 'Tres notas de la clase, cada una con el minuto del video en que se escribió. Va marcada la del minuto que corre.',
  },
  'corte-tarjeta-desde-nota': {
    small: corteTarjetaDesdeNota,
    large: corteTarjetaDesdeNota,
    width: 968,
    height: 692,
    alt: 'Una nota de la clase a punto de volverse tarjeta. Pregunta por la enzima que atrapa la glucosa en el hígado y la respuesta es glucocinasa.',
  },
  'corte-repaso': {
    small: corteRepaso,
    large: corteRepaso,
    width: 1016,
    height: 762,
    alt: 'Una tarjeta sobre la insulina con la respuesta a la vista y los botones Otra vez, Difícil, Bien y Fácil.',
  },
  'corte-repaso-tel': {
    small: corteRepasoTel,
    large: corteRepasoTel,
    width: 780,
    height: 816,
    alt: 'Una tarjeta de repaso en el teléfono. Pregunta por la insulina, la respuesta está a la vista y abajo están los botones Otra vez, Difícil, Bien y Fácil con los días que faltan para volver a verla.',
  },
  'corte-cuestionario': {
    small: corteCuestionario,
    large: corteCuestionario,
    width: 1016,
    height: 762,
    alt: 'Una pregunta de opción múltiple sobre la glucólisis con la respuesta ya elegida.',
  },
  'corte-progreso': {
    small: corteProgreso,
    large: corteProgreso,
    width: 1019,
    height: 764,
    alt: 'La gráfica de las tarjetas que van a tocar en los próximos 30 días, con los repasos y las nuevas.',
  },
  'corte-mazos': {
    small: corteMazos,
    large: corteMazos,
    width: 987,
    height: 740,
    alt: 'Los mazos ordenados por unidad y por clase, cada uno con las tarjetas que tocan hoy y su botón Repasar.',
  },
  'corte-calendario': {
    small: corteCalendario,
    large: corteCalendario,
    width: 970,
    height: 728,
    alt: 'Tres semanas del calendario con prácticas, seminarios, pendientes y dos parciales en el color de cada materia.',
  },
  'corte-hoy': {
    small: corteHoy,
    large: corteHoy,
    width: 1016,
    height: 816,
    alt: 'El repaso del día. Tocan 32 tarjetas en unos 7 minutos, tres nuevas, seis por aprender y 23 por repasar. Abajo empiezan los mazos.',
  },
} as const;
