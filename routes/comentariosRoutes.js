import express, { Router } from 'express';
import mongoose from 'mongoose';
import sharp from 'sharp';
import Comentario from '../models/comentarioModel.js';
import User from '../models/userModel.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { buscarPontosTuristicos } from '../services/pontosService.js';
import { eLinkDeImagemDrive } from '../utils/fotoDrive.js';

const router = Router({ mergeParams: true });
const LIMITE_PAGINA = 15;
const LIMITE_FOTO = 1280 * 1024;
const formatoId = /^[a-z0-9-]{1,100}$/i;
const erro = (status, message) => Object.assign(new Error(message), { status });
const normalizarComentario = (c, curtido = false) => ({
  id: String(c._id), autorNome: c.autorNome, texto: c.texto, dica: c.dica,
  totalFotos: c.totalFotos, totalCurtidas: c.totalCurtidas, criadoEm: c.createdAt, curtido,
});

router.use((req, _res, next) => {
  if (!formatoId.test(req.params.pontoId)) return next(erro(404, 'Ponto turístico não encontrado.'));
  next();
});

router.get('/', async (req, res) => {
  const pagina = Number(req.query.pagina ?? 1);
  if (!Number.isInteger(pagina) || pagina < 1 || pagina > 10000) throw erro(400, 'Página inválida.');
  const id = req.session?.isLoggedIn && req.session.userId;
  const usuario = mongoose.isObjectIdOrHexString(id) ? new mongoose.Types.ObjectId(id) : null;
  const comentarios = await Comentario.aggregate([
    { $match: { pontoId: req.params.pontoId } },
    { $sort: { totalCurtidas: -1, createdAt: -1, _id: -1 } },
    { $skip: (pagina - 1) * LIMITE_PAGINA },
    { $limit: LIMITE_PAGINA + 1 },
    { $project: { autorNome: 1, texto: 1, dica: 1, totalFotos: 1, totalCurtidas: 1, createdAt: 1,
      curtido: usuario ? { $in: [usuario, '$curtidoPor'] } : { $literal: false } } },
  ]);
  res.set('Cache-Control', 'no-store').json({
    success: true,
    comentarios: comentarios.slice(0, LIMITE_PAGINA).map(c => normalizarComentario(c, c.curtido)),
    proximaPagina: comentarios.length > LIMITE_PAGINA ? pagina + 1 : null,
  });
});

async function prepararFoto(base64) {
  if (typeof base64 !== 'string' || base64.length > Math.ceil(LIMITE_FOTO / 3) * 4
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    throw erro(400, 'Anexe fotos JPEG de até 1,25 MB cada.');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > LIMITE_FOTO || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) {
    throw erro(400, 'Anexe fotos JPEG válidas de até 1,25 MB cada.');
  }
  try {
    // A recodificação reduz o tamanho e descarta metadados da foto.
    return await sharp(bytes, { limitInputPixels: 24_000_000, failOn: 'error' })
      .autoOrient().resize({ width: 1440, height: 1440, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 }).toBuffer();
  } catch {
    throw erro(400, 'Não foi possível preparar uma das fotos anexadas.');
  }
}

router.post('/', requireAuth, express.json({ limit: '6mb' }), async (req, res) => {
  const { texto, dica = '', fotos = [] } = req.body ?? {};
  if (typeof texto !== 'string' || !texto.trim() || texto.trim().length > 1000) {
    throw erro(400, 'Escreva um comentário de até 1.000 caracteres para publicar.');
  }
  if (typeof dica !== 'string' || dica.trim().length > 300) throw erro(400, 'A dica pode ter até 300 caracteres.');
  if (!Array.isArray(fotos) || fotos.length > 3) throw erro(400, 'Anexe até 3 fotos por comentário.');

  const pontoId = req.params.pontoId;
  if (!(await buscarPontosTuristicos()).some(p => p.id === pontoId)) throw erro(404, 'Ponto turístico não encontrado.');
  const autor = await User.findById(req.session.userId).select('name').lean();
  if (!autor) throw erro(401, 'Entre novamente para publicar.');
  const anexos = [];
  for (const foto of fotos) anexos.push(await prepararFoto(foto));
  const comentario = await Comentario.create({
    pontoId, autor: autor._id, autorNome: autor.name, texto: texto.trim(), dica: dica.trim(),
    fotos: anexos, totalFotos: anexos.length,
  });
  res.status(201).json({ success: true, comentario: normalizarComentario(comentario) });
});

router.put('/:comentarioId/curtida', requireAuth, express.json({ limit: '2kb' }), async (req, res) => {
  const { curtido } = req.body ?? {};
  if (typeof curtido !== 'boolean') throw erro(400, 'Informe se o comentário está curtido.');
  if (!mongoose.isObjectIdOrHexString(req.params.comentarioId)) throw erro(404, 'Comentário não encontrado.');
  const usuario = new mongoose.Types.ObjectId(req.session.userId);
  const comentario = await Comentario.findOneAndUpdate(
    { _id: req.params.comentarioId, pontoId: req.params.pontoId },
    [
      { $set: { curtidoPor: curtido ? { $setUnion: ['$curtidoPor', [usuario]] } : { $setDifference: ['$curtidoPor', [usuario]] } } },
      { $set: { totalCurtidas: { $size: '$curtidoPor' } } },
    ],
    { new: true, timestamps: false, projection: { totalCurtidas: 1 } },
  ).lean();
  if (!comentario) throw erro(404, 'Comentário não encontrado.');
  res.json({ success: true, curtido, totalCurtidas: comentario.totalCurtidas });
});

router.get('/:comentarioId/fotos/:indice', async (req, res) => {
  const { comentarioId, indice, pontoId } = req.params;
  if (!mongoose.isObjectIdOrHexString(comentarioId) || !/^[0-2]$/.test(indice)) throw erro(404, 'Foto não encontrada.');
  const doc = await Comentario.findOne({ _id: comentarioId, pontoId }).select('+fotos +fotosLinks');
  const posicao = Number(indice);
  const link = doc?.fotosLinks?.[posicao];
  if (eLinkDeImagemDrive(link)) return res.set('Cache-Control', 'public, max-age=300').redirect(302, link);
  const foto = doc?.fotos?.[posicao];
  if (!foto) throw erro(404, 'Foto não encontrada.');
  res.set({ 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' })
    .type('image/jpeg').send(Buffer.from(foto));
});

router.use((err, _req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ success: false, error: 'As fotos ultrapassaram o limite de envio.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ success: false, error: 'Dados do comentário inválidos.' });
  next(err);
});

export default router;
