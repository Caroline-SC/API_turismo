import test from 'node:test';
import assert from 'node:assert/strict';
import { recomendarRestaurantes, faixaPreco } from '../services/restaurantesService.js';
const ponto = {latitude:-12.97, longitude:-38.51};
const lista = [30,45,50,80,120].map((precoPorPessoa,i)=>({...ponto,id:String(i),precoPorPessoa,faixaPreco:faixaPreco(precoPorPessoa)}));
test('recomenda uma opção por faixa sem orçamento',()=>assert.deepEqual(recomendarRestaurantes(lista,ponto,null).map(r=>r.faixaPreco),['economico','moderado','premium']));
test('orçamento retorna até três opções dentro da faixa e do limite',()=>assert.equal(recomendarRestaurantes(lista,ponto,null,50).length,3));
test('exclui restaurantes distantes e sem orçamento suficiente',()=>assert.deepEqual(recomendarRestaurantes([{...lista[0],latitude:0}],ponto,null,50),[]));
