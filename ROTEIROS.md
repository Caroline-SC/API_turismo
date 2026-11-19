# Roteiros personalizados

## Motor e limites

Modelo **RandomForestRegressor em Python/scikit-learn**, supervisionado, pontua
atrações de 0 a 5. Atributos: afinidade com interesses, gratuidade, fração do dia
necessária para visitar, tamanho do grupo, dias e distância da origem.
Uma busca beam search em Node.js combina essas pontuações com deslocamentos e
impõe horários, atrações obrigatórias, almoço e até cinco atrações por dia.
Não garante a solução global ótima. Quando não encontra um plano, retorna 422
sem salvar um roteiro parcial nem ignorar atrações obrigatórias.

O primeiro treinamento usa 6.000 amostras **sintéticas**, com política inicial
de preferência e ruído. Não foi treinado com avaliações reais de turistas.
`ml/artifacts/metrics.json` registra origem dos dados, versões, MAE e R² em 20%
de dados reservados. Métricas sintéticas só avaliam a política simulada.
`ml/train.py --csv avaliacoes.csv` aceita dados reais: uma coluna por atributo
em `ml/features.py` (normalizados de 0 a 1) e coluna `avaliacao` de 0 a 5,
com no mínimo 100 registros. Validar também com usuários antes de produção.

## Instalação

Python 3.13, Node.js 22. No PowerShell, nesta pasta:

```powershell
# Use o caminho do Python instalado se o PATH ainda não tiver atualizado.
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
npm.cmd run ml:train
npm.cmd run ml:test
npm.cmd test
npm.cmd run dev
```

A API encontra `.venv/Scripts/python.exe` automaticamente no Windows
(`.venv/bin/python` em Linux). Alternativa: `PYTHON_BIN` no ambiente/.env.
Reinstale com `ml/requirements-lock.txt` para reproduzir o ambiente local.
Não é necessário iniciar Flask ou outro servidor: Node inicia Python por
subprocesso, com JSON via stdin/stdout, sem shell, timeout e concorrência limitada.
Modelo ausente/Python indisponível gera 503; não há substituição silenciosa por
regras. Retreine após trocar versões de dependências. Nunca carregue arquivos
joblib de usuários ou fontes desconhecidas.

A inferência tem limite de 120 segundos para acomodar carregamentos lentos.
Pontuações iguais são reaproveitadas por até cinco minutos (máximo 32 entradas),
com invalidação quando o modelo é alterado. Pedidos simultâneos iguais compartilham
a inferência, mas cada criação continua salvando seu próprio roteiro. Timeout e
modelo ausente têm mensagens distintas; detalhes técnicos ficam no terminal.

## Endpoints

É necessário fazer login em `POST /api/users/login` e manter o cookie da sessão.
No frontend: `credentials: 'include'`. O usuário vem exclusivamente da sessão;
um campo `usuario` enviado no JSON é ignorado.

- `POST /api/roteiros`: gera e salva; resposta 201 `{ success, roteiro }`.
- `GET /api/roteiros?pagina=1&limite=20`: lista resumos do usuário, sem `plano`.
- `GET /api/roteiros/:id`: plano completo do usuário.
- `DELETE /api/roteiros/:id`: exclui somente se pertencer ao usuário.

ID de outro usuário retorna 404. Dados inválidos: 400; restrições inviáveis:
422; falha de ML/roteamento: 503. Cada roteiro guarda `usuario` (ObjectId/ref
User), `nome`, `plano` e timestamps. Plano é snapshot dos dados da geração.
A coleção `roteiros` é a fonte de verdade. O antigo array `User.roteiros` não
é preenchido: consulte os endpoints novos. Não exige migração dos usuários.

Exemplo de corpo (coordenadas do restaurante são **dados de teste**; substitua
por um estabelecimento real antes de usar):

```json
{
  "nome": "Passeio histórico",
  "dias": 2,
  "horaInicio": "09:00",
  "horaFim": "18:00",
  "pessoas": 3,
  "transporte": "carro",
  "interesses": ["historico", "cultural"],
  "pontosObrigatorios": ["pelourinho"],
  "origem": { "latitude": -12.974, "longitude": -38.51 },
  "comerciais": [
    { "nome": "Restaurante informado pelo usuário", "latitude": -12.974,
      "longitude": -38.51, "precoPorPessoa": 40 }
  ]
}
```

`pontosObrigatorios`, `origem`, `comerciais`, `interesses` são opcionais.
Use IDs existentes de `/api/pontos`. Dias: 1–14; pessoas: 1–100; catálogo: até
150 atrações; restaurantes: até 20. Horários no mesmo dia, duração mínima de
duas horas. A pausa de restaurante só entra quando o intervalo diário tem
sobreposição com 12h–13h (`início < 13:00` e `fim > 12:00`). Assim, 09h–12h,
13h–17h e passeios à noite não recebem pausa de almoço. Não repete atrações entre
dias. Sem origem, começa na primeira parada; não inclui retorno ao hotel.

## Dados para o frontend

`roteiro.plano.dias[]` contém:

- `numero`, `titulo`, `quantidadePontos` (1–5), `pontosIds` em ordem de visita;
- `horaInicio`, `horaFim`, `minutosLivres`;
- `paradas[]`: `tipo` (`atracao` ou `almoco`), `localId`, `pontoId` quando
  atração, nome, coordenadas, início/fim, duração, custo individual e do grupo;
- `trechos[]`: `origemId`, `destinoId`, coordenadas, `saida`, `chegada`,
  `duracaoMinutos`, `distanciaKm`, `fonte`, `geometria`, `instrucoes`,
  `navegacaoUrl` (abre a navegação do trecho no Google Maps);
- totais de deslocamento, distância, `custoConhecido`, `custoTotalEstimado`.

Geometria de rua, quando disponível, é GeoJSON LineString, coordenadas na ordem
**[longitude, latitude]**. Use mapa compatível (Leaflet, MapLibre, Google Maps).
Não é acompanhamento GPS em tempo real; esse recurso exige implementação no
frontend. Links de cada trecho evitam limites de waypoints em dispositivos.

## Almoço, preços e tempo

Quando a janela diária passa por 12h–13h, reserva uma parada comercial de almoço,
próxima do meio-dia, com 60
minutos base. Quando `comerciais` contém restaurantes, seleciona um próximo e
contabiliza o deslocamento. **Sem restaurantes, é apenas uma reserva de almoço
na região, não um estabelecimento real confirmado**: `localConfirmado=false`,
nome “Restaurante a definir nesta região” e aviso no plano. Envie restaurantes
para obter uma parada comercial definida. Não consulta funcionamento, reservas
ou lotação. Uma futura planilha pode fornecer essa lista sem mudar o contrato.

Na planilha de atrações, além das coordenadas:

| Coluna opcional | Conteúdo |
| --- | --- |
| `preco_por_pessoa` | Ingresso em reais, número sem R$, ponto ou vírgula decimal |
| `tempo_visita_minutos` | Duração base de 1 a 720 minutos; ausente usa 60 |

`gratuito=sim` força custo de ingresso zero. Ingresso/almoço multiplica por
pessoas. Grupo aumenta permanência 2,5% por pessoa adicional, limitado a 50%.
Preço desconhecido fica `null`, nunca é tratado como grátis; custo conhecido é
parcial e custo total fica `null`. Moeda BRL; transporte não está incluído.

## Distâncias e caminhos

Sem configuração externa, estima distância por Haversine × 1,3, caminhada a
4 km/h ou carro a 18 km/h. `fonte=estimativa_geografica`, `geometria=null` e
`instrucoes=[]`: **não desenhar como caminho real pelas ruas**. Usa esses tempos
nas restrições, mas vias, acessos, trânsito e segurança não foram verificados.

Para trajetos reais de carro, configure um servidor OSRM com suporte a Table:

```dotenv
OSRM_URL=http://seu-servidor-osrm:5001
```

O Table fornece distâncias/tempos para a seleção; Route retorna geometria e
manobras dos trechos escolhidos. Não há trânsito em tempo real. O backend OSRM
deve aceitar o tamanho do catálogo + restaurantes + origem no Table; configure
o limite do seu servidor. Falhas retornam 503, sem inventar geometria.
`a_pe` continua estimado: perfil driving não é usado para simular caminhada.

Referências: [OSRM API](https://project-osrm.org/docs/v5.24.0/api/),
[Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started),
[persistência de modelos scikit-learn](https://scikit-learn.org/stable/model_persistence).

## Verificação

`npm.cmd test` cobre dados da planilha, múltiplos dias, almoço, horários,
custos/grupo, pontos obrigatórios, parâmetros inválidos, OSRM simulado, HTTP
de criação com inferência Python real e isolamento entre usuários. MongoDB é
substituído nos testes: eles não gravam na base real. `npm.cmd run ml:test`
cobre atributos, normalização, determinismo e preferência do modelo treinado.
