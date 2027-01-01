// De dónde lee Resumen lo suyo. Las pruebas ponen sus propias lecturas
import { createContext } from 'react';
import { instructorHomeReaders, type InstructorHomeReaders } from './homeData';

export const InstructorHomeContext = createContext<InstructorHomeReaders>(instructorHomeReaders);
