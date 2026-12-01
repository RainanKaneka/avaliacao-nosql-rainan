# Evidências do estudante

Nome: Rainan de Oliveira Reis
Turma: 3º Semestre - DSM
Data: 30/11/2026

Coleção Postman usada nos testes: `docs/avaliacao-nosql.postman_collection.json` (executada via Newman com 20 requisições e 35 asserções aprovadas, print em `docs/print_testes_postman.png`).

## 1. API e CRUD
- Health: `GET /api/health` retornou HTTP 200 com `{"status":"ok","database":true}`.
- POST: `POST /api/products` com o produto `Monitor 24` (preço 899.9, estoque 10, `categoriaId: "6b0e044f9edfabb16f1342a4"`) retornou HTTP 201 com o documento criado (`_id: "6b0e0494a8594ba0c7551b75"`, `createdAt` e `updatedAt`). Também testei preço negativo, estoque negativo, estoque decimal e `categoriaId` inválido (todos deram 400), além de categoria inexistente (404).
- GET por ID: `GET /api/products/6b0e0494a8594ba0c7551b75` retornou HTTP 200 com os dados do produto. ID fora do formato ObjectId retornou 400 e um ObjectId que não existe no banco retornou 404.
- PATCH: `PATCH /api/products/6b0e0494a8594ba0c7551b75` com `{"preco": 950, "estoqueDelta": -2, "descricao": "Monitor atualizado"}` retornou HTTP 200. O preço foi atualizado com `$set` para 950, a descrição mudou e o estoque foi reduzido de 10 para 8 usando `$inc`. Ao mandar `estoqueDelta: -100`, a API recusou com HTTP 400 para não deixar o estoque negativo.
- DELETE: `DELETE /api/products/6b0e0494a8594ba0c7551b75` retornou HTTP 200 marcando `ativo: false` (desativação lógica). Consultei o mesmo ID depois pelo GET e o documento continuava salvo no banco como inativo.

## 2. Operadores
- Igualdade: `GET /api/products?ativo=true` retornou apenas os produtos ativos (total: 13).
- Comparação/intervalo: `GET /api/products?estoqueMax=10` usou `$lte` e trouxe 10 itens; `GET /api/products?precoMin=100&precoMax=500` usou `$gte` e `$lte` e trouxe 6 itens dentro da faixa.
- Regex: `GET /api/products?termo=usb` buscou sem diferenciar maiúsculas/minúsculas em `nome`, `descricao` e `tags`, trazendo 5 produtos (`Pen Drive 64GB`, `Microfone USB`, `Headset USB`, `Webcam HD` e `Mouse Óptico`). O termo passa por limite de 50 caracteres e escape de caracteres especiais (testado com `usb(test)+[a-z]`, retornou 200 sem erro).
- Operadores lógicos: `GET /api/products?ativo=true&precoMin=100` combinou com `$and` (padrão) e trouxe 9 produtos. Com `modo=ou` (`GET /api/products?ativo=true&precoMin=100&modo=ou`), usou `$or` e trouxe 17 produtos.
- $exists: `GET /api/products?somenteComDescricao=true` filtrou os produtos que têm descrição (17 itens) e `somenteComDescricao=false` trouxe 1 item criado sem o campo `descricao` (`Cabo HDMI 2m`).

## 3. Paginação e aggregation
- Parâmetros de paginação testados: `GET /api/products?page=1&limit=5` retornou 5 itens, `page: 1`, `limit: 5`, `total: 18` e `totalPages: 4`, ordenados por `createdAt` e `_id`. A página 2 (`page=2&limit=5`) não repetiu nenhum item da página 1. Com `limit=100`, a API travou o limite em `50` conforme pedido.
- Resultado do relatório por categoria: `GET /api/reports/stock-by-category` usou pipeline com `$match` (`ativo: true`), `$group` com `$multiply`, `$lookup` em `categories`, `$unwind`, `$project` e `$sort`.

  Na base logo após o seed (12 produtos ativos):
  ```json
  [
    {
      "categoriaId": "6b0e044f9edfabb16f1342a3",
      "categoriaNome": "Informática",
      "quantidadeProdutos": 3,
      "totalEstoque": 16,
      "valorTotalEstoque": 66500
    },
    {
      "categoriaId": "6b0e044f9edfabb16f1342a6",
      "categoriaNome": "Armazenamento",
      "quantidadeProdutos": 3,
      "totalEstoque": 91,
      "valorTotalEstoque": 18380
    },
    {
      "categoriaId": "6b0e044f9edfabb16f1342a4",
      "categoriaNome": "Periféricos",
      "quantidadeProdutos": 3,
      "totalEstoque": 62,
      "valorTotalEstoque": 14959
    },
    {
      "categoriaId": "6b0e044f9edfabb16f1342a5",
      "categoriaNome": "Áudio",
      "quantidadeProdutos": 3,
      "totalEstoque": 46,
      "valorTotalEstoque": 6947.5
    }
  ]
  ```
  Depois de cadastrar `Cabo HDMI 2m` (preço 35, estoque 15) e desativar o `Monitor 24` criado no teste, `Periféricos` passou para 4 produtos, 77 unidades em estoque e valor total de 15484.

## 4. Segurança e monitoramento
- Como as credenciais são protegidas: `MONGODB_URI` fica somente no arquivo `.env`, que está listado no `.gitignore` (conferido com `git check-ignore`). A URI não é impressa nos logs e o `error-handler.ts` não devolve stack trace nem detalhes internos na resposta HTTP. Em ambiente com autenticação, o usuário do banco deve ter apenas a permissão necessária (`readWrite`) no banco da aplicação.
- Validações/filtros permitidos: os filtros em `query-builders.ts` leem apenas parâmetros previstos na lista permitida, convertem os tipos antes de montar a consulta e rejeitam chaves com `$` ou objetos aninhados (testei `GET /api/products?preco[$gt]=0` e `GET /api/products?$where=1==1`, ambos bloqueados com HTTP 400). O `app.ts` também usa `helmet`, `cors` e limite de `50kb` no JSON.
- Explain: executionTimeMillis: na consulta `db.products.find({ ativo: true, preco: { $gte: 100, $lte: 1000 } }).explain("executionStats")`, deu `2` ms usando o índice composto `ativo_1_preco_1` (estágios `FETCH` + `IXSCAN`). Na consulta por `{ categoriaId, ativo: true }` com o índice `categoriaId_1_ativo_1`, deu `0` ms (`FETCH` + `IXSCAN`).
- Explain: totalDocsExamined / totalKeysExamined:
  - Com índice `ativo_1_preco_1`: `totalDocsExamined: 6` e `totalKeysExamined: 6` para `nReturned: 6`.
  - Sem índice (forçando `COLLSCAN` com `.hint({ $natural: 1 })`): `totalDocsExamined: 18` e `totalKeysExamined: 0` para os mesmos 6 resultados, tendo que ler a coleção inteira.
  - Com índice `categoriaId_1_ativo_1`: `totalDocsExamined: 4` e `totalKeysExamined: 4` para `nReturned: 4`.
  O índice evita a varredura completa da coleção (`COLLSCAN`) e faz o MongoDB examinar só os documentos que batem com o filtro, o que faz bastante diferença quando a base cresce.

## 5. Backup e restauração
- Comando de backup:
  ```bash
  mongodump --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm" --out="./backup"
  ```
  Exportou 4 documentos de `categories` e 18 de `products` na pasta `./backup` (que também está no `.gitignore`).
- Comando de restauração:
  ```bash
  mongorestore --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm_restore" "./backup/avaliacao_nosql_dsm"
  ```
  Restaurou os 22 documentos sem erros (0 falhas), incluindo os índices `nome_1`, `categoriaId_1_ativo_1` e `ativo_1_preco_1`.
- Como confirmou a restauração: abri o banco de destino com `mongosh "mongodb://127.0.0.1:27017/avaliacao_nosql_dsm_restore"` e conferi `db.getCollectionNames()` (`['categories', 'products']`), `db.categories.countDocuments()` (4) e `db.products.countDocuments()` (18).
