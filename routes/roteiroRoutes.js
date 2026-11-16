import { Router } from 'express';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { criarRoteiro, listarRoteiros, obterRoteiro, excluirRoteiro, atualizarProgresso, obterTrajeto } from '../controllers/roteiroController.js';

const router = Router();
router.use(requireAuth);
router.post('/', criarRoteiro);
router.get('/', listarRoteiros);
router.get('/:id', obterRoteiro);
router.patch('/:id/progresso', atualizarProgresso);
router.post('/:id/trajeto', obterTrajeto);
router.delete('/:id', excluirRoteiro);
export default router;
