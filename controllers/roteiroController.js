import mongoose from 'mongoose';
import Roteiro from '../models/roteiroModel.js';
import { gerarESalvarRoteiro } from '../services/roteiroService.js';
import { falhaRoteiro } from '../services/roteiroValidation.js';
import { avancarProgresso, resumoRoteiro } from '../services/roteiroProgress.js';
import { navegarAteParada } from '../services/roteiroNavigation.js';

const filtroDono = req => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw falhaRoteiro('ID de roteiro inválido.');
  return { _id: req.params.id, usuario: req.session.userId };
};
export async function criarRoteiro(req, res, next) {
  try {
    const roteiro = await gerarESalvarRoteiro(req.session.userId, req.body);
    res.status(201).json({ success: true, roteiro });
  } catch (err) { next(err); }
}
export async function listarRoteiros(req, res, next) {
  try {
    const limite = Math.min(50, Math.max(1, Number.parseInt(req.query.limite, 10) || 20));
    const pagina = Math.max(1, Math.min(10000, Number.parseInt(req.query.pagina, 10) || 1));
    const roteiros = await Roteiro.find({ usuario: req.session.userId }).select('nome createdAt updatedAt progresso plano.parametros plano.dias.paradas.nome plano.dias.paradas.tipo plano.dias.quantidadePontos plano.custoConhecido plano.custoTotalEstimado').sort({ createdAt: -1 }).skip((pagina - 1) * limite).limit(limite).lean();
    res.json({ success: true, pagina, limite, roteiros: roteiros.map(resumoRoteiro) });
  } catch (err) { next(err); }
}
export async function obterRoteiro(req, res, next) {
  try {
    const roteiro = await Roteiro.findOne(filtroDono(req));
    if (!roteiro) throw falhaRoteiro('Roteiro não encontrado.', 404);
    res.json({ success: true, roteiro });
  } catch (err) { next(err); }
}
export async function excluirRoteiro(req, res, next) {
  try {
    const roteiro = await Roteiro.findOneAndDelete(filtroDono(req));
    if (!roteiro) throw falhaRoteiro('Roteiro não encontrado.', 404);
    res.json({ success: true, message: 'Roteiro excluído.' });
  } catch (err) { next(err); }
}
export async function atualizarProgresso(req, res, next) {
  try {
    const filtro = filtroDono(req);
    const roteiro = await Roteiro.findOne(filtro);
    if (!roteiro) throw falhaRoteiro('Roteiro não encontrado.', 404);
    const progresso = avancarProgresso(roteiro.plano, roteiro.progresso, req.body);
    const versaoAnterior = progresso.versao - 1;
    const controle = versaoAnterior === 0 ? { $or: [{ 'progresso.versao': 0 }, { 'progresso.versao': { $exists: false } }] } : { 'progresso.versao': versaoAnterior };
    const atualizado = await Roteiro.findOneAndUpdate({ ...filtro, ...controle }, { $set: { progresso } }, { new: true, runValidators: true });
    if (!atualizado) throw falhaRoteiro('O roteiro mudou. Recarregue antes de continuar.', 409);
    res.json({ success: true, progresso: atualizado.progresso });
  } catch (err) { next(err); }
}
export async function obterTrajeto(req, res, next) {
  try {
    const roteiro = await Roteiro.findOne(filtroDono(req));
    if (!roteiro) throw falhaRoteiro('Roteiro não encontrado.', 404);
    const dia = req.body?.dia, parada = req.body?.parada;
    if (!Number.isInteger(dia) || !Number.isInteger(parada) || dia < 0 || parada < 0) throw falhaRoteiro('Dia e parada inválidos.');
    const destino = roteiro.plano.dias[dia]?.paradas[parada];
    if (!destino) throw falhaRoteiro('Parada não encontrada.', 404);
    if (destino.tipo === 'almoco' && !destino.localConfirmado) throw falhaRoteiro('Escolha um restaurante nesta região e confirme a chegada manualmente.', 422);
    const trajeto = await navegarAteParada(req.body.origem, destino, roteiro.plano.parametros.transporte);
    res.json({ success: true, trajeto });
  } catch (err) { next(err); }
}
