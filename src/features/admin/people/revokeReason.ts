// El motivo de la baja de un promotor. Una sola regla para Personas y para la tarjeta de Promotores. Obligatorio, de 3 a
// 300 letras, sin contar los espacios de los lados
export const REVOKE_REASON_MIN = 3;
export const REVOKE_REASON_MAX = 300;

export const isValidRevokeReason = (value: string): boolean => {
  const length = value.trim().length;
  return length >= REVOKE_REASON_MIN && length <= REVOKE_REASON_MAX;
};
