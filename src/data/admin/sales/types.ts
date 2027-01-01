// Contrato de la gráfica de ventas y de la tabla de ventas por instructor del tablero del admin
import type { AdminOrder, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';

export const SALES_RANGES = ['1D', '5D', '1M', '6M', 'YTD', '1A', '5A', 'MAX'] as const;
export type SalesRange = (typeof SALES_RANGES)[number];

export type SalesBucket = 'hour' | 'day' | 'week' | 'month' | 'year';

export interface SalesPoint {
  /** Inicio del periodo, ISO con zona */
  start: string;
  /** Cobrado menos devuelto, cursos y planes */
  incomeMxn: number;
  /** Alumnos distintos que compraron en ese periodo */
  students: number;
  /** Cobros de ese periodo, uno por curso. Uno que se devolvió sigue contando. Falta si la base no tiene el detalle */
  sales?: number;
}

export interface SalesSeries {
  bucket: SalesBucket;
  /** Sin huecos. Un periodo sin ventas viene en cero */
  points: SalesPoint[];
  totalMxn: number;
  /** El total del periodo anterior del mismo largo. null en MAX */
  previousMxn: number | null;
  // Los cuatro que siguen faltan si la base no tiene el detalle. Los de antes son null en MAX, igual que previousMxn
  totalSales?: number;
  previousSales?: number | null;
  /** Cuentas distintas en todo el periodo. No es la suma de los puntos, porque quien compra dos días sale en los dos */
  totalStudents?: number;
  previousStudents?: number | null;
}

export interface InstructorSales {
  /** null son los cursos sin instructor asignado */
  instructorId: string | null;
  name: string | null;
  students: number;
  /** De 0 a 100, parte de sus ventas que llegó por un promotor */
  promoterPct: number;
  /** De 0 a 100, parte de sus ventas que se devolvió */
  refundPct: number;
  /** Lo que se queda la plataforma por cada venta, sobre lo vendido menos devoluciones y comisiones de promotores */
  royaltyMxn: number;
  /** Lo que cobra el instructor. Vendido menos devoluciones, comisiones de promotores y la regalía de la plataforma */
  balanceMxn: number;
}

/** Una parte de la regalía. A quién le toca y qué porcentaje. Vive en la base y la captura el admin */
export interface RoyaltyShare {
  label: string;
  pct: number;
}

/** Lo que le toca a una parte en un periodo */
export interface RoyaltyAmount {
  label: string;
  amountMxn: number;
}

export interface SalesInsightsApi {
  /** Con el detalle de admin_sales_series_detail. Si la base no lo tiene, la serie de siempre, con menos puntos */
  series(range: SalesRange): Promise<CourseAdminResult<SalesSeries>>;
  byInstructor(range: SalesRange): Promise<CourseAdminResult<InstructorSales[]>>;
  /** Las partes vigentes de la regalía. Vacío es que no se retiene nada */
  royalty(): Promise<CourseAdminResult<RoyaltyShare[]>>;
  /** Reemplaza las partes. Solo cuenta para ventas nuevas, salvo la primera vez, que cuenta para todas. false si no cambió */
  saveRoyalty(shares: RoyaltyShare[]): Promise<CourseAdminResult<boolean>>;
  /** Lo que le toca a cada parte en el periodo. Suma lo mismo que royaltyMxn de la tabla */
  royaltySplit(range: SalesRange): Promise<CourseAdminResult<RoyaltyAmount[]>>;
  /** Una compra por su id, para ir a ella desde un aviso */
  order(orderId: string): Promise<CourseAdminResult<AdminOrder | null>>;
}
