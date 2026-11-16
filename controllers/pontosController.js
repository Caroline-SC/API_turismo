import { buscarPontosTuristicos } from '../services/pontosService.js';
import { pontoResponse } from '../utils/pontoResponse.js';

// Remove acentos e deixa em minúsculo para evitar erro de digitação na busca
const normalizarTexto = (texto = '') =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const getAllPontos = async (req, res, next) => {
  try {
    let pontos = await buscarPontosTuristicos();
    const { categoria, bairro, gratuito, busca } = req.query;

    if (categoria) {
      const catBuscada = normalizarTexto(categoria);
      pontos = pontos.filter((p) =>
        p.categorias.some((c) => normalizarTexto(c) === catBuscada)
      );
    }

    if (bairro) {
      const bairroBuscado = normalizarTexto(bairro);
      pontos = pontos.filter((p) =>
        normalizarTexto(p.bairro).includes(bairroBuscado)
      );
    }

    if (gratuito !== undefined) {
      const querGratuito = gratuito === 'true' || gratuito === 'sim';
      pontos = pontos.filter((p) => p.gratuito === querGratuito);
    }

    if (busca) {
      const termo = normalizarTexto(busca);
      pontos = pontos.filter(
        (p) =>
          normalizarTexto(p.nome).includes(termo) ||
          normalizarTexto(p.historiaResumida).includes(termo) ||
          normalizarTexto(p.bairro).includes(termo)
      );
    }

    res.json({
      success: true,
      total: pontos.length,
      pontos: pontos.map(ponto => {
        const resposta = pontoResponse(ponto);
        if (req.query.resumo === 'true') {
          const { historiaLonga, dicas, ...resumo } = resposta;
          return resumo;
        }
        return resposta;
      }),
    });
  } catch (err) {
    next(err);
  }
};

export const getPontosByCategoria = async (req, res, next) => {
  try {
    const catBuscada = normalizarTexto(req.params.categoria);
    const pontos = await buscarPontosTuristicos();

    const filtrados = pontos.filter((p) =>
      p.categorias.some((c) => normalizarTexto(c) === catBuscada)
    );

    res.json({
      success: true,
      categoria: req.params.categoria,
      total: filtrados.length,
      pontos: filtrados.map(pontoResponse),
    });
  } catch (err) {
    next(err);
  }
};

export const getPontosByBairro = async (req, res, next) => {
  try {
    const bairroBuscado = normalizarTexto(req.params.bairro);
    const pontos = await buscarPontosTuristicos();

    const filtrados = pontos.filter((p) =>
      normalizarTexto(p.bairro).includes(bairroBuscado)
    );

    res.json({
      success: true,
      bairro: req.params.bairro,
      total: filtrados.length,
      pontos: filtrados.map(pontoResponse),
    });
  } catch (err) {
    next(err);
  }
};

export const getPontoById = async (req, res, next) => {
  try {
    const idBuscado = normalizarTexto(req.params.id);
    const pontos = await buscarPontosTuristicos();

    const ponto = pontos.find((p) => normalizarTexto(p.id) === idBuscado);

    if (!ponto) {
      return res.status(404).json({
        success: false,
        error: 'Ponto turístico não encontrado',
      });
    }

    res.json({
      success: true,
      ponto: pontoResponse(ponto),
    });
  } catch (err) {
    next(err);
  }
};
export const searchPontosByNome = async (req, res, next) => {
  try {
    const termo = normalizarTexto(req.query.nome || req.params.nome || '');

    if (!termo) {
      return res.status(400).json({
        success: false,
        error: 'Informe um termo para pesquisar pelo nome',
      });
    }

    const pontos = await buscarPontosTuristicos();

    // Filtra apenas os pontos cujo nome COMEÇA com o texto digitado
    const resultados = pontos.filter((p) => {
  const nomeNorm = normalizarTexto(p.nome);
  const palavras = nomeNorm.split(' ');
  return nomeNorm.startsWith(termo) || palavras.some((palavra) => palavra.startsWith(termo));
});

    res.json({
      success: true,
      termo,
      total: resultados.length,
      pontos: resultados.map(pontoResponse),
    });
  } catch (err) {
    next(err);
  }
};
