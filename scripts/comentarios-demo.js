import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import Comentario from '../models/comentarioModel.js';
import User from '../models/userModel.js';
import { connectDatabase } from '../config/database.js';
import { linkImagemDrive } from '../utils/fotoDrive.js';

const perfis = ['Lia', 'Caio', 'Bia'];
const registros = [
  ['pelourinho', 'seguranca', 0, 'Eu adoraria caminhar pelo Pelô de novo. Pra curtir o passeio com mais tranquilidade, eu prefiro as ruas movimentadas e fico de olho pra evitar sustos, inclusive assaltos.', 'Guarde o celular depois de tirar as fotos e carregue a bolsa perto do corpo.'],
  ['pelourinho', 'calcado', 1, 'Fui de sapato de sola fina, subi e desci as ladeiras e meu pé ficou doendo no fim do dia. Da próxima vez eu vou de tênis.', 'Use tênis confortável, com sola que não escorregue no calçamento.'],
  ['sorveteria-da-ribeira', 'sorvete', 2, 'Eu escolheria o de coco de novo: bem cremoso e com gosto de coco mesmo! Vi uma referência de cerca de R$ 16 por bola, mas vale conferir o cardápio no dia.', '', 'ribeira'],
  ['porto-da-barra', 'praia', 0, 'O Porto da Barra é lindo! Gostei da água e de ficar olhando a orla da areia. Perto das pedras, eu entraria com calma.', 'Cuidado com as pedras molhadas. Combine o preço com os vendedores das barracas antes de pegar cadeira, guarda-sol ou pedir algo.', 'barra'],
  ['arena-fonte-nova', 'ingresso', 1, 'Eu achei a Fonte Nova enorme por fora. Se for pra jogo ou show, vale comprar o ingresso antes. Também descobri que dá pra conhecer por dentro com o tour guiado.', 'Confira se tem jogo, evento ou visita guiada no dia e veja o valor do ingresso.'],
  ['praia-da-paciencia', 'mar', 2, 'Achei a Praia da Paciência muito bonita! No dia em que fui, o mar estava calminho e deu vontade de ficar a tarde toda.', 'As condições do mar mudam. Confira a maré e a sinalização antes de entrar.'],
  ['elevador-lacerda', 'vista', 0, 'Achei o Elevador Lacerda lindo. O que eu mais gostei foi parar na parte de cima e olhar a baía antes de seguir o passeio.', 'Confira na entrada se a subida está gratuita ou se há tarifa no dia.'],
  ['mercado-modelo', 'compras', 1, 'No Mercado Modelo eu comprei umas fitinhas coloridas e uma lembrancinha de cerâmica. Demorei escolhendo as cores, mas foi uma das minhas partes favoritas do passeio.', 'Se quiser garimpar lembrancinhas, compare os preços entre as bancas antes de comprar.', 'mercado'],
];

const modoAplicar = process.argv.includes('--aplicar');
const links = new Map();
for (const arg of process.argv.slice(2).filter(x => x !== '--aplicar')) {
  const separador = arg.indexOf('=');
  const chave = arg.slice(0, separador);
  const link = linkImagemDrive(arg.slice(separador + 1));
  if (!registros.some(r => r[5] === chave) || !link) throw new Error('Informe links do Drive como ribeira=ID, barra=ID ou mercado=ID.');
  const resposta = await fetch(link, { signal: AbortSignal.timeout(12000) });
  const tipo = resposta.headers.get('content-type') ?? '';
  await resposta.body?.cancel();
  if (!resposta.ok || !tipo.startsWith('image/')) throw new Error(`O link do Drive para ${chave} ainda não é acessível como imagem no app.`);
  links.set(chave, link);
}

console.log(`${perfis.length} perfis fictícios, ${registros.length} comentários, ${links.size} imagens verificadas.`);
if (modoAplicar) {
  try {
    await connectDatabase();
    const usuarios = [];
    for (const nome of perfis) {
      const name = `${nome} · Demonstração`;
      const email = `citour-demo-comentarios-${nome.toLowerCase()}@example.invalid`;
      const password_hash = await bcrypt.hash(randomBytes(32).toString('hex'), 8);
      const agora = new Date();
      // Estes perfis não fazem login. O endereço reservado não aceita entrega de e-mail.
      usuarios.push(await User.collection.findOneAndUpdate({ email }, { $setOnInsert: {
        email, name, password_hash, authVersion: 0, favoritos: [], interesses: [], roteiros: [],
        createdAt: agora, updatedAt: agora,
      } }, { upsert: true, returnDocument: 'after', projection: { name: 1 } }));
    }
    for (const [pontoId, chave, indice, texto, dica, imagem] of registros) {
      const _id = new mongoose.Types.ObjectId(createHash('sha256').update(`citour/comentario-demo/v1/${pontoId}/${chave}`).digest('hex').slice(0, 24));
      const autor = usuarios[indice];
      const linksFoto = links.get(imagem);
      await Comentario.updateOne({ _id }, {
        $set: { pontoId, autor: autor._id, autorNome: autor.name, texto: '[Relato de demonstração] ' + texto, dica,
          ...(linksFoto ? { fotosLinks: [linksFoto], totalFotos: 1 } : {}) },
        $setOnInsert: { curtidoPor: [], totalCurtidas: 0 },
      }, { upsert: true, runValidators: true });
    }
    const gravados = await Comentario.find({ autor: { $in: usuarios.map(u => u._id) } }).select('pontoId totalFotos').lean();
    console.log(`${gravados.length} comentários de demonstração verificados no banco, ${gravados.reduce((s, c) => s + c.totalFotos, 0)} imagens vinculadas.`);
  } finally { await mongoose.disconnect(); }
}
