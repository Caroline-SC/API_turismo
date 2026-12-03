export const falhaRoteiro = (mensagem, status = 400) => Object.assign(new Error(mensagem), { status });
export const minutos = (hora) => {
  if (typeof hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) {
    throw falhaRoteiro('Horários devem usar HH:mm.');
  }
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};
export const coordenadasValidas = p => Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90
  && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;

export function validarPedido(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw falhaRoteiro('Informe os parâmetros do roteiro.');
  const { dias, horaInicio, horaFim, pessoas = 1, interesses = [], pontosObrigatorios = [], comerciais = [], transporte = 'a_pe' } = body;
  const orcamento = body.orcamento ?? null;
  if (orcamento != null && (!Number.isFinite(orcamento) || orcamento <= 0 || orcamento > 10000000)) throw falhaRoteiro('Orçamento inválido.');
  if (!Number.isInteger(dias) || dias < 1 || dias > 14) throw falhaRoteiro('dias deve ser um inteiro entre 1 e 14.');
  if (!Number.isInteger(pessoas) || pessoas < 1 || pessoas > 100) throw falhaRoteiro('pessoas deve ser um inteiro entre 1 e 100.');
  const inicio = minutos(horaInicio), fim = minutos(horaFim);
  if (fim - inicio < 120) {
    throw falhaRoteiro('Reserve pelo menos duas horas, com o término depois do início no mesmo dia.');
  }
  if (!['a_pe', 'carro'].includes(transporte)) throw falhaRoteiro('transporte deve ser a_pe ou carro.');
  if (!Array.isArray(interesses) || interesses.length > 20 || interesses.some(x => typeof x !== 'string' || !x.trim() || x.length > 80)) throw falhaRoteiro('interesses deve ser uma lista de textos (até 20).');
  if (!Array.isArray(pontosObrigatorios) || pontosObrigatorios.length > dias * 5 || pontosObrigatorios.some(x => typeof x !== 'string' || !x.trim() || x.length > 200)) throw falhaRoteiro('pontosObrigatorios deve conter IDs, no máximo cinco por dia solicitado.');
  if (!Array.isArray(comerciais) || comerciais.length > 20) throw falhaRoteiro('comerciais deve ser uma lista com até 20 restaurantes.');
  const restaurantes = comerciais.map((p, i) => {
    if (!p || typeof p.nome !== 'string' || !p.nome.trim() || p.nome.length > 150 || !coordenadasValidas(p)) throw falhaRoteiro('Cada restaurante precisa de nome, latitude e longitude válidos.');
    if (p.precoPorPessoa != null && (!Number.isFinite(p.precoPorPessoa) || p.precoPorPessoa < 0 || p.precoPorPessoa > 100000)) throw falhaRoteiro('Preço de restaurante inválido.');
    return { id: `comercial:${i}`, nome: p.nome.trim(), latitude: p.latitude, longitude: p.longitude, precoPorPessoa: p.precoPorPessoa ?? null };
  });
  if (body.origem != null && !coordenadasValidas(body.origem)) throw falhaRoteiro('origem precisa de latitude e longitude válidas.');
  return { dias, horaInicio, horaFim, pessoas, interesses: [...new Set(interesses)], pontosObrigatorios: [...new Set(pontosObrigatorios)], comerciais: restaurantes, transporte, orcamento,
    origem: body.origem ? { id: 'origem', nome: 'Origem do dia', latitude: body.origem.latitude, longitude: body.origem.longitude } : null };
}
