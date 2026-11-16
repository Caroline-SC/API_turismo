import { falhaRoteiro, coordenadasValidas } from './roteiroValidation.js';
import { distanciaKm } from './roteiroRouting.js';

export const progressoInicial = () => ({ dia: 0, parada: 0, status: 'pronto', chegouEm: null, concluidas: [], versao: 0 });
export function avancarProgresso(plano, anterior, pedido, agora = new Date()) {
  const p = { ...progressoInicial(), ...anterior, concluidas: [...(anterior?.concluidas || [])] };
  if (!Number.isInteger(pedido?.versao) || pedido.versao !== p.versao) throw falhaRoteiro('O roteiro foi atualizado em outro momento. Recarregue para continuar.', 409);
  const { acao } = pedido;
  if (acao === 'iniciar' || acao === 'reiniciar') {
    const dia = pedido.dia ?? p.dia;
    if (!Number.isInteger(dia) || !plano.dias[dia]?.paradas?.length) throw falhaRoteiro('Dia de roteiro inválido.');
    if (acao === 'reiniciar') p.concluidas = p.concluidas.filter(chave => !chave.startsWith(dia + ':'));
    if (dia === p.dia && ['em_trajeto', 'visitando', 'pausado'].includes(p.status) && acao !== 'reiniciar') {
      if (p.status === 'pausado') p.status = p.anterior || 'em_trajeto';
    } else {
      const parada = plano.dias[dia].paradas.findIndex((_, i) => !p.concluidas.includes(`${dia}:${i}`));
      if (parada < 0) throw falhaRoteiro('Este dia já foi concluído. Use reiniciar para visitá-lo novamente.', 409);
      Object.assign(p, { dia, parada, status: 'em_trajeto', chegouEm: null, chegadaManual: false });
    }
  } else if (acao === 'chegar') {
    if (p.status !== 'em_trajeto') throw falhaRoteiro('Inicie ou retome o trajeto antes de registrar a chegada.', 409);
    const destino = plano.dias[p.dia]?.paradas[p.parada];
    if (!destino) throw falhaRoteiro('Parada inválida.');
    if (pedido.manual !== true && ((!destino.localConfirmado && destino.tipo === 'almoco') || !pedido.origem || !coordenadasValidas(pedido.origem) || !coordenadasValidas(destino) || distanciaKm(pedido.origem, destino) > 0.1)) {
      throw falhaRoteiro('A localização ainda não confirma a chegada. Aproxime-se ou confirme manualmente.');
    }
    Object.assign(p, { status: 'visitando', chegouEm: agora.toISOString(), chegadaManual: pedido.manual === true });
  } else if (acao === 'proximo') {
    if (p.status !== 'visitando') throw falhaRoteiro('Confirme a chegada antes de concluir esta visita.', 409);
    const chave = `${p.dia}:${p.parada}`;
    if (!p.concluidas.includes(chave)) p.concluidas.push(chave);
    const ultima = p.parada >= plano.dias[p.dia].paradas.length - 1;
    Object.assign(p, { status: ultima ? 'concluido' : 'em_trajeto', parada: ultima ? p.parada : p.parada + 1, chegouEm: null, chegadaManual: false });
  } else if (acao === 'pausar') {
    if (!['em_trajeto', 'visitando'].includes(p.status)) throw falhaRoteiro('Não há um roteiro em andamento para pausar.', 409);
    p.anterior = p.status; p.status = 'pausado';
  } else if (acao === 'retomar') {
    if (p.status !== 'pausado') throw falhaRoteiro('Este roteiro não está pausado.', 409);
    p.status = p.anterior || 'em_trajeto';
  } else throw falhaRoteiro('Ação de acompanhamento inválida.');
  p.versao++;
  return p;
}

export function resumoRoteiro(roteiro) {
  const plano = roteiro.plano || {}, parametros = plano.parametros || {};
  return { _id: roteiro._id, nome: roteiro.nome, createdAt: roteiro.createdAt, updatedAt: roteiro.updatedAt, progresso: roteiro.progresso || progressoInicial(), resumo: {
    dias: parametros.dias || plano.dias?.length || 0, pessoas: parametros.pessoas || 1, horaInicio: parametros.horaInicio, horaFim: parametros.horaFim,
    quantidadePontos: (plano.dias || []).reduce((s, d) => s + (d.quantidadePontos || 0), 0),
    pontos: (plano.dias || []).flatMap(d => (d.paradas || []).filter(p => p.tipo === 'atracao').map(p => p.nome)).slice(0, 5),
    custoConhecido: plano.custoConhecido, custoTotalEstimado: plano.custoTotalEstimado,
  } };
}
