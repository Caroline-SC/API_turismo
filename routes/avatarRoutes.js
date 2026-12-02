import express, { Router } from 'express';
import User from '../models/userModel.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { criarArmazenamentoAvatar } from '../services/avatarDrive.js';

export function criarRotasAvatar(armazenamento = criarArmazenamentoAvatar()) {
  const router = Router();
  router.use(requireAuth);
  router.get('/', async (req, res) => {
    const usuario = await User.findById(req.session.userId).select('avatarUrl').lean();
    if (!usuario) return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
    res.set('Cache-Control', 'private, no-store');
    const avatarUrl = usuario.avatarUrl ?? null;
    if (!avatarUrl || !armazenamento.configurado) {
      return res.json({ success: true, avatarUrl, imagem: null, driveConfigurado: armazenamento.configurado });
    }
    const foto = await armazenamento.ler(avatarUrl);
    res.json({ success: true, avatarUrl, imagem: 'data:image/jpeg;base64,' + foto.toString('base64'), driveConfigurado: true });
  });
  router.put('/', express.json({ limit: '360kb' }), async (req, res) => {
    const avatarUrl = await armazenamento.salvar(req.body?.foto);
    const usuario = await User.findByIdAndUpdate(req.session.userId, { $set: { avatarUrl } }, { new: true }).select('avatarUrl').lean();
    if (!usuario) return res.status(404).json({ success: false, error: 'Usuário não encontrado.' });
    res.json({ success: true, avatarUrl: usuario.avatarUrl });
  });
  router.use((err, _req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ success: false, error: 'A foto de perfil ultrapassou o limite de envio.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ success: false, error: 'Dados da foto inválidos.' });
    next(err);
  });
  return router;
}
