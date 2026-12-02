import { coordenadasValidas, falhaRoteiro, minutos } from './roteiroValidation.js';

const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const categoria = s => {
  const n = normalizar(s);
  if (n.startsWith('histor')) return 'historico';
  if (n.startsWith('cultur')) return 'cultural';
  return n;
};
const hora = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const dinheiro = n => Math.round(n * 100) / 100;
const FIM_PRAIA = 15 * 60;
const ALVO_FAROL = 16 * 60 + 30;

function perfilHorario(ponto) {
  const nome = normalizar(ponto.nome);
  if (nome.includes('dique do tororo')) return 'manha';
  if (nome.includes('farol da barra') || nome.includes('forte de santo antonio da barra')) return 'fimDeTarde';
  if (nome.startsWith('praia ') || ponto.categorias?.some(c => categoria(c) === 'praia')) return 'praia';
  return null;
}

function programar(ordem, pedido, roteador, perfis, esperarFarol = false) {
  const inicio = minutos(pedido.horaInicio), fim = minutos(pedido.horaFim);
  const fatorGrupo = 1 + Math.min(0.5, (pedido.pessoas - 1) * 0.025);
  const almocoMin = Math.ceil(60 * fatorGrupo);
  const incluirAlmoco = inicio < 13 * 60 && fim > 12 * 60;
  const alvo = Math.min(Math.max(720, inicio), fim - almocoMin);
  let agora = inicio, atual = pedido.origem, alimentado = false, qualidadeHorario = 0;
  const paradas = [], trechos = [];
  function mover(local) {
    if (!atual || atual.id === local.id || (atual.latitude === local.latitude && atual.longitude === local.longitude)) return true;
    const t = roteador.trecho(atual, local);
    if (!t) return false;
    trechos.push({ ...t, saida: hora(agora), chegada: hora(agora + t.duracaoMinutos) });
    agora += t.duracaoMinutos;
    return true;
  }
  function almocar(referencia) {
    const perto = atual || referencia;
    const restaurantes = pedido.comerciais.map(p => ({ p, t: roteador.trecho(perto, p) }))
      .filter(x => x.t).sort((a, b) => a.t.duracaoMinutos - b.t.duracaoMinutos);
    if (pedido.comerciais.length && !restaurantes.length) return false;
    const local = restaurantes[0]?.p || { ...perto, id: `almoco:${ordem[0].id}`, nome: 'Restaurante a definir nesta região', precoPorPessoa: null };
    if (!mover(local)) return false;
    const chegada = agora;
    agora = Math.max(agora, alvo);
    if (agora > 840 || agora + almocoMin > fim) return false;
    paradas.push({ tipo: 'almoco', comercial: true, localId: local.id, nome: local.nome, latitude: local.latitude, longitude: local.longitude,
      localConfirmado: Boolean(restaurantes.length), chegada: hora(chegada), inicio: hora(agora), fim: hora(agora + almocoMin), duracaoMinutos: almocoMin,
      esperaMinutos: agora - chegada, custoPorPessoa: local.precoPorPessoa, custoGrupo: local.precoPorPessoa == null ? null : dinheiro(local.precoPorPessoa * pedido.pessoas) });
    agora += almocoMin;
    atual = local;
    alimentado = true;
    return true;
  }
  for (const ponto of ordem) {
    const duracao = Math.ceil((ponto.tempoVisitaMinutos || 60) * fatorGrupo);
    const perfil = perfis.get(ponto.id);
    const inicioIdeal = perfil === 'praia' ? 7 * 60 : perfil === 'fimDeTarde' && esperarFarol && ponto === ordem.at(-1) ? ALVO_FAROL : 0;
    const t = atual ? roteador.trecho(atual, ponto) : { duracaoMinutos: 0 };
    if (!t) return null;
    if (incluirAlmoco && !alimentado && Math.max(agora + t.duracaoMinutos, inicioIdeal) + duracao > alvo) {
      if (!almocar(ponto)) return null;
    }
    if (!mover(ponto)) return null;
    const chegada = agora;
    agora = Math.max(agora, inicioIdeal);
    if (agora + duracao > (perfil === 'praia' ? Math.min(fim, FIM_PRAIA) : fim)) return null;
    if (perfil === 'manha') qualidadeHorario += Math.max(0, 45 - Math.max(0, agora - 9 * 60) / 4);
    if (perfil === 'fimDeTarde') qualidadeHorario += Math.max(0, 80 - Math.abs(agora - ALVO_FAROL) / 2) - (agora - chegada) / 8;
    const preco = ponto.gratuito ? 0 : ponto.precoPorPessoa ?? null;
    paradas.push({ tipo: 'atracao', pontoId: ponto.id, localId: ponto.id, nome: ponto.nome, latitude: ponto.latitude, longitude: ponto.longitude,
      imagemUrl: ponto.imagemUrl ?? null, categorias: ponto.categorias ?? [], dicas: ponto.dicas ?? null, perfilHorario: perfil,
      esperaMinutos: agora - chegada,
      inicio: hora(agora), fim: hora(agora + duracao), duracaoMinutos: duracao,
      duracaoEstimada: true, custoPorPessoa: preco, custoGrupo: preco == null ? null : dinheiro(preco * pedido.pessoas) });
    agora += duracao;
    atual = ponto;
  }
  if (incluirAlmoco && !alimentado && !almocar(ordem.at(-1))) return null;
  return { agenda: { paradas, trechos, horaInicio: pedido.horaInicio, horaFim: hora(agora), minutosLivres: fim - agora }, qualidadeHorario };
}

// Beam search: compara sequências de até 5 visitas e mantém as 24 melhores
// em cada profundidade. Recebe a afinidade do modelo Python e impõe restrições;
// a busca não garante ótimo global. Sem recomendação, aceita modo de teste puro.
export function planejarRoteiro(pontos, pedido, roteador, recomendacao = null) {
  if (pontos.length > 150) throw falhaRoteiro('Catálogo acima do limite de 150 pontos para este planejador.', 422);
  const catalogo = new Map(pontos.map(p => [p.id, p]));
  const perfis = new Map(pontos.map(p => [p.id, perfilHorario(p)]));
  for (const id of pedido.pontosObrigatorios) {
    if (!catalogo.has(id)) throw falhaRoteiro(`Ponto obrigatório inexistente: ${id}.`);
    if (!coordenadasValidas(catalogo.get(id))) throw falhaRoteiro(`Ponto obrigatório sem coordenadas válidas: ${id}.`, 422);
  }
  const interesses = new Set(pedido.interesses.map(categoria));
  const permiteFimDeTarde = minutos(pedido.horaFim) > ALVO_FAROL;
  const obrigatorios = new Set(pedido.pontosObrigatorios);
  const usados = new Set(), dias = [];
  const validos = pontos.filter(coordenadasValidas);
  if (validos.length < pedido.dias) throw falhaRoteiro('Não há atrações com coordenadas suficientes para todos os dias sem repetir visitas.', 422);
  for (let dia = 1; dia <= pedido.dias; dia++) {
    let beam = [{ ordem: [], score: 0 }], melhor;
    const restantes = validos.filter(p => !usados.has(p.id));
    const minObrigatorios = Math.max(0, obrigatorios.size - (pedido.dias - dia) * 5);
    const maxVisitas = Math.min(5, restantes.length - (pedido.dias - dia));
    for (let profundidade = 1; profundidade <= maxVisitas; profundidade++) {
      const proximos = [];
      for (const estado of beam) {
        for (const p of restantes) {
          if (estado.ordem.some(x => x.id === p.id)) continue;
          const ordem = [...estado.ordem, p];
          const normal = programar(ordem, pedido, roteador, perfis);
          const farol = permiteFimDeTarde ? ordem.find(x => perfis.get(x.id) === 'fimDeTarde') : null;
          // Testa o Farol no final mesmo quando ele entrou cedo na sequência da busca.
          const ordemFimDeTarde = farol && [...ordem.filter(x => x !== farol), farol];
          const fimDeTarde = ordemFimDeTarde && programar(ordemFimDeTarde, pedido, roteador, perfis, true);
          if (!normal && !fimDeTarde) continue;
          const obrig = ordem.filter(x => obrigatorios.has(x.id)).length;
          const afinidade = ordem.reduce((s, x) => s + (x.categorias || []).filter(c => interesses.has(categoria(c))).length, 0);
          const preferencia = recomendacao
            ? ordem.reduce((s, x) => s + recomendacao.scores[x.id] * 30, 0)
            : afinidade * 100;
          const pontuar = ({ agenda, qualidadeHorario }) => obrig * 10000 + preferencia + ordem.length * 40
            + qualidadeHorario - agenda.trechos.reduce((s, t) => s + t.duracaoMinutos, 0);
          const melhorHorario = fimDeTarde && (!normal || pontuar(fimDeTarde) > pontuar(normal)) ? fimDeTarde : normal;
          const { agenda } = melhorHorario;
          const score = pontuar(melhorHorario);
          proximos.push({ ordem, score });
          if (obrig >= minObrigatorios && (!melhor || score > melhor.score)) {
            melhor = { ordem: melhorHorario === fimDeTarde ? ordemFimDeTarde : ordem, agenda, score };
          }
        }
      }
      beam = proximos.sort((a, b) => b.score - a.score).slice(0, 24);
      if (!beam.length) break;
    }
    if (!melhor) throw falhaRoteiro(`Não foi possível montar o dia ${dia} nos horários informados. Amplie o horário ou reduza as exigências.`, 422);
    for (const p of melhor.ordem) { usados.add(p.id); obrigatorios.delete(p.id); }
    const { paradas, trechos } = melhor.agenda;
    for (const parada of paradas) {
      if (parada.tipo === 'atracao') parada.pontuacaoML = recomendacao?.scores[parada.pontoId] ?? null;
    }
    const custoConhecido = dinheiro(paradas.reduce((s, p) => s + (p.custoGrupo ?? 0), 0));
    dias.push({ numero: dia, titulo: `Dia ${dia}`, quantidadePontos: melhor.ordem.length, pontosIds: melhor.ordem.map(p => p.id), ...melhor.agenda,
      custoConhecido, custoTotalEstimado: paradas.some(p => p.custoGrupo == null) ? null : custoConhecido,
      distanciaKm: dinheiro(trechos.reduce((s, t) => s + t.distanciaKm, 0)), deslocamentoMinutos: trechos.reduce((s, t) => s + t.duracaoMinutos, 0) });
  }
  if (obrigatorios.size) throw falhaRoteiro(`Não foi possível incluir todos os pontos obrigatórios: ${[...obrigatorios].join(', ')}. Amplie dias/horários.`, 422);
  const avisos = ['Horários de funcionamento e disponibilidade não foram verificados.', 'Custos não incluem transporte. Tempos de visita e deslocamento são estimados; não incluem trânsito em tempo real.', 'Não inclui retorno à origem; sem origem informada, o dia começa na primeira parada.'];
  if (recomendacao?.modelo.origemTreinamento === 'sintetica_politica_inicial') avisos.push('Modelo de recomendação treinado com dados sintéticos; ainda não validado com preferências reais de turistas.');
  if (roteador.fonte !== 'osrm') avisos.push('Distâncias usam linha reta com fator 1,3 e velocidades médias (4 km/h a pé; 18 km/h de carro). Não são trajetos de rua; geometria permanece nula.');
  if (dias.some(d => d.paradas.some(p => p.tipo === 'almoco' && !p.localConfirmado))) avisos.push('Almoço reservado em região próxima, mas o estabelecimento comercial ainda precisa ser escolhido. Envie comerciais para definir um restaurante.');
  if (validos.length !== pontos.length) avisos.push('Atrações sem coordenadas válidas foram desconsideradas.');
  const custoCompleto = dias.every(d => d.custoTotalEstimado != null);
  if (!custoCompleto) avisos.push('Há preços desconhecidos. custoConhecido é parcial; custoTotalEstimado fica nulo até informar todos os preços.');
  return { versao: 1, motor: recomendacao ? 'python_random_forest_com_beam_search' : 'busca_heuristica_beam_search', modelo: recomendacao?.modelo ?? null, moeda: 'BRL', parametros: pedido, dias, avisos,
    custoConhecido: dinheiro(dias.reduce((s, d) => s + d.custoConhecido, 0)), custoTotalEstimado: custoCompleto ? dinheiro(dias.reduce((s, d) => s + d.custoTotalEstimado, 0)) : null };
}
