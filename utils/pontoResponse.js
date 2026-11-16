// Mantém o mesmo contrato nas listagens, no detalhe e nos favoritos.
export const pontoResponse = (ponto) => ({
  ...ponto,
  latitude: ponto.latitude ?? null,
  longitude: ponto.longitude ?? null,
});
