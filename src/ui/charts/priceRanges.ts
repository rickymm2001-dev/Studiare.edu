// Los periodos del selector de una gráfica de precio, en el orden de las aplicaciones de bolsa. Son los mismos que ya
// pide la gráfica de ventas del administrador (SALES_RANGES)
export const PRICE_RANGES = ['1D', '5D', '1M', '6M', 'YTD', '1A', '5A', 'MAX'] as const;
export type PriceRange = (typeof PRICE_RANGES)[number];
