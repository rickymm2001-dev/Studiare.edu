import buildIndex from './indice';

export default function globalTeardown(): void {
  buildIndex();
}
