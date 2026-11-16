import { Router } from 'express';
import {
  getAllPontos,
  getPontosByCategoria,
  getPontosByBairro,
  searchPontosByNome,
  getPontoById,
} from '../controllers/pontosController.js';

const router = Router();

router.get('/', getAllPontos);
router.get('/buscar', searchPontosByNome);
router.get('/categoria/:categoria', getPontosByCategoria);
router.get('/bairro/:bairro', getPontosByBairro);
router.get('/:id', getPontoById); // <-- TEM QUE FICAR POR ÚLTIMO

export default router;