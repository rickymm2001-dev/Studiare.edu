// En qué nivel van los títulos de los apartados de una clase. En el renglón del curso la clase cuelga de su unidad (h3), y en su
// propia pantalla cuelga del título de la pantalla
import { createContext } from 'react';

export const SectionHeadingContext = createContext<'h2' | 'h4'>('h4');
