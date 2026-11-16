export function pontosVisitados(roteiros) {
  const ids = new Set();
  for (const roteiro of roteiros) {
    const progresso = roteiro.progresso || {};
    const chaves = [...(progresso.concluidas || [])];
    if (progresso.status === 'visitando' || (progresso.status === 'pausado' && progresso.anterior === 'visitando')) chaves.push(`${progresso.dia}:${progresso.parada}`);
    for (const chave of chaves) {
      if (!/^\d+:\d+$/.test(chave)) continue;
      const [dia, indice] = chave.split(':').map(Number);
      const parada = roteiro.plano?.dias?.[dia]?.paradas?.[indice];
      if (parada?.tipo === 'atracao' && parada.pontoId) ids.add(parada.pontoId);
    }
  }
  return [...ids];
}
