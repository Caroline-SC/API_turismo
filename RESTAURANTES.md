# Catálogo de restaurantes

O arquivo `restaurantes.csv` é o catálogo inicial e modelo de importação no Google Sheets. Os preços iniciais são estimativas de planejamento, não preços de cardápio verificados; confirme valores e horários antes da visita. Preencha `imagem_url` com a URL da foto de cada restaurante.

Para conectar o Google Sheets, importe o CSV em uma nova planilha de restaurantes, disponibilize o catálogo para leitura do backend e configure `GOOGLE_RESTAURANTES_SHEET_ID` no `.env` com o ID da planilha. O backend consulta novamente após um minuto. Sem a variável, o catálogo local é utilizado.

Faixas por pessoa: econômica até R$ 50; moderada acima de R$ 50 até R$ 100; premium acima de R$ 100.
