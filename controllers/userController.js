import User from '../models/userModel.js';
import { buscarPontosTuristicos } from '../services/pontosService.js';
import { pontoResponse } from '../utils/pontoResponse.js';
import Roteiro from '../models/roteiroModel.js';
import { pontosVisitados } from '../utils/visitados.js';

export const createUser = async (req, res, next) => {
  try {
    const { name, email, password_hash } = req.body;
    const user = await User.create({ name, email, password_hash });
    res.status(201).json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

const buscarUsuarioDaSessao = async (req) => {
  const userId = req.session.userId;
  if (req.params.id && req.params.id !== String(userId)) {
    throw new Error('Not allowed');
  }
  const user = await User.findById(userId);
  if (!user) throw new Error('User not found');
  return user;
};

export const getUser = async (req, res, next) => {
  try {
    const user = await buscarUsuarioDaSessao(req);
    const roteiros = await Roteiro.find({ usuario: user._id, $or: [{ 'progresso.concluidas.0': { $exists: true } }, { 'progresso.status': 'visitando' }, { 'progresso.status': 'pausado', 'progresso.anterior': 'visitando' }] }).select('plano.dias.paradas.pontoId plano.dias.paradas.tipo progresso').lean();
    res.json({ success: true, user, visitados: pontosVisitados(roteiros) });
  } catch (err) {
    next(err);
  }
};

export const updateUser = async (req, res, next) => {
  try {
    const user = await buscarUsuarioDaSessao(req);
    for (const campo of ['name', 'email', 'password_hash', 'interesses']) {
      if (req.body[campo] !== undefined) user[campo] = req.body[campo];
    }
    // save executa a validação e o hash da senha definidos no modelo.
    await user.save();
    req.session.userName = user.name;
    req.session.userEmail = user.email;
    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const user = await buscarUsuarioDaSessao(req);
    await user.deleteOne();
    await new Promise((resolve, reject) => {
      req.session.destroy((err) => err ? reject(err) : resolve());
    });
    res.clearCookie('app_turismo.sid');
    res.json({ success: true, message: 'User deleted successfully' });
  } catch (err) {
    next(err);
  }
};

// Adiciona ou remove um ponto dos favoritos (Toggle)
export const toggleFavorito = async (req, res, next) => {
  try {
    const { pontoId } = req.params; // ex: "pelourinho"

    // 1. Verifica se o ponto realmente existe na planilha
    const pontos = await buscarPontosTuristicos();
    const pontoExiste = pontos.some((p) => p.id === pontoId);

    if (!pontoExiste) {
      return res.status(404).json({
        success: false,
        error: 'Ponto turístico não encontrado',
      });
    }

    // 2. Busca o usuário logado
    const user = await User.findById(req.session.userId);
    if (!user) throw new Error('User not found');

    // 3. Se já está nos favoritos, remove; se não está, adiciona
    const jaFavoritado = user.favoritos.includes(pontoId);

    if (jaFavoritado) {
      user.favoritos = user.favoritos.filter((id) => id !== pontoId);
    } else {
      user.favoritos.push(pontoId);
    }

    await user.save();

    res.json({
      success: true,
      favoritado: !jaFavoritado,
      favoritos: user.favoritos,
    });
  } catch (err) {
    next(err);
  }
};

// Retorna os favoritos do usuário já cruzados com os dados completos da planilha
export const getFavoritosDetalhados = async (req, res, next) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) throw new Error('User not found');

    const todosPontos = await buscarPontosTuristicos();

    // Cruza os IDs salvos no Mongo com os objetos completos do Google Sheets
    const favoritosCompletos = todosPontos.filter((ponto) =>
      user.favoritos.includes(ponto.id)
    );

    res.json({
      success: true,
      total: favoritosCompletos.length,
      ids: user.favoritos,
      favoritos: favoritosCompletos.map(ponto => {
        const resposta = pontoResponse(ponto);
        if (req.query.resumo !== 'true') return resposta;
        const { historiaLonga, dicas, ...resumo } = resposta;
        return resumo;
      }),
    });
  } catch (err) {
    next(err);
  }
};
// PUT é idempotente: cliques e respostas concorrentes não invertem a intenção.
export const definirFavorito = async (req, res, next) => {
  try {
    const { pontoId } = req.params, { favoritado } = req.body || {};
    if (typeof favoritado !== 'boolean') return res.status(400).json({ success: false, error: 'Informe favoritado como true ou false.' });
    if (favoritado) {
      const pontos = await buscarPontosTuristicos();
      if (!pontos.some(p => p.id === pontoId)) return res.status(404).json({ success: false, error: 'Ponto turístico não encontrado.' });
    }
    const update = favoritado ? { $addToSet: { favoritos: pontoId } } : { $pull: { favoritos: pontoId } };
    const user = await User.findByIdAndUpdate(req.session.userId, update, { new: true, runValidators: true });
    if (!user) throw new Error('User not found');
    res.json({ success: true, favoritado, favoritos: user.favoritos });
  } catch (err) { next(err); }
};
