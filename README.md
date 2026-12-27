# Estoque sem venda dupla

![CI](https://github.com/Willianpimenta/estoque-sem-venda-dupla/actions/workflows/ci.yml/badge.svg)

A loja tem **um** iPhone. Duas pessoas clicam em comprar no mesmo instante. O sistema consulta o banco para as duas, vê uma unidade para as duas e vende para as duas. Nenhum erro aparece no log, e alguém vai ligar para o cliente pedindo desculpas.

Este projeto é um controle de estoque construído em volta desse problema: a venda é segura com compras simultâneas, e há testes que provam.

![Laboratório comparando três formas de vender: a primeira vende mais do que existe, as outras duas não](docs/imagens/laboratorio.png)

O **laboratório** roda a mesma disputa contra o PostgreSQL com três formas de escrever a venda. Dá para mudar o número de compradores e ver a primeira falhar ao vivo.

## A solução

Conferir e baixar no mesmo comando ([`estoque.ts`](src/modules/produtos/estoque.ts)):

```sql
UPDATE produtos SET quantidade = quantidade + $2   -- $2 é negativo na venda
WHERE id = $1 AND quantidade + $2 >= 0
RETURNING quantidade, preco_centavos
```

O Postgres trava a linha durante o `UPDATE`. Quem chega depois espera e reavalia a condição com o valor já atualizado. Se nenhuma linha voltar, não havia estoque.

```mermaid
sequenceDiagram
    participant A as Pessoa A
    participant DB as PostgreSQL
    participant B as Pessoa B
    A->>DB: UPDATE ... WHERE quantidade >= 1
    B->>DB: UPDATE ... WHERE quantidade >= 1
    Note over DB: B espera a linha ser liberada
    DB-->>A: 1 linha, restam 0
    A->>DB: grava pedido e COMMIT
    Note over DB: B reavalia: 0 >= 1 é falso
    DB-->>B: 0 linhas
    B-->>B: 409, acabou de esgotar
```

## Os outros problemas do caminho

| Situação | O que acontece aqui |
|---|---|
| O estoque baixou, mas o pedido falhou ao gravar | Tudo está na mesma transação, então a baixa é desfeita |
| Pedido com 3 itens e o último não tem | Nenhum item é vendido |
| Um pedido com A e B, outro com B e A | As travas são sempre pegas na ordem do produto, o que evita deadlock |
| Clique duplo ou internet que repete a chamada | O cabeçalho `Idempotency-Key` devolve o mesmo pedido, sem comprar de novo |
| Dois cancelamentos do mesmo pedido | O estoque volta uma vez só |
| "Por que tem 7 e não 8?" | Toda mudança gera uma linha no histórico, e a soma sempre bate com o saldo |
| Um erro futuro no código | `CHECK (quantidade >= 0)` no banco é a última barreira |

## Os testes que importam

Todos rodam contra um PostgreSQL de verdade, porque banco simulado não tem trava de linha.

- Duas pessoas e uma unidade: um `201` e um `409`.
- Cinquenta pessoas e dez unidades: exatamente dez vendas.
- Quarenta pedidos com produtos em ordem trocada: nenhum deadlock.
- Dez cliques simultâneos com a mesma chave: um pedido.
- Falha provocada no banco no meio da compra: o estoque não muda.

Depois de cada teste de API, o conjunto confere se o saldo de todos os produtos bate com o histórico. Os testes também foram conferidos no sentido contrário: tirando a condição do `UPDATE` ou a ordenação das travas, eles falham.

O CI repete a disputa pela última unidade contra os contêineres reais.

## Rodando

```bash
git clone https://github.com/Willianpimenta/estoque-sem-venda-dupla
cd estoque-sem-venda-dupla
docker compose up --build
# em outro terminal, para começar com dados de exemplo:
docker compose exec api node dist/scripts/seed.js
```

Painel em <http://localhost:3334> e documentação da API em <http://localhost:3334/docs>. As tabelas são criadas sozinhas.

<details>
<summary>Desenvolvimento sem Docker na API</summary>

```bash
docker compose up -d db
npm install
cp .env.example .env
npm run seed      # catálogo e pedidos de exemplo
npm run dev       # API na porta 3334
npm run dev:web   # painel com recarga automática
npm test          # precisa do banco no ar
```

</details>

## Telas

![Lista de produtos com a ficha de um deles, venda, entrada e histórico](docs/imagens/estoque.png)

| Pedidos | Documentação da API |
|---|---|
| ![Lista de pedidos](docs/imagens/pedidos.png) | ![Swagger](docs/imagens/api.png) |

## API

| Método | Rota | O que faz |
|---|---|---|
| `POST` `GET` | `/api/produtos` | Cadastra e lista (`busca`, `abaixoDoMinimo`) |
| `GET` `PATCH` | `/api/produtos/:id` | Consulta e edita. A quantidade não é editável |
| `POST` | `/api/produtos/:id/entradas` | Dá entrada no estoque |
| `GET` | `/api/produtos/:id/movimentacoes` | Histórico |
| `POST` `GET` | `/api/pedidos` | Compra e lista |
| `GET` | `/api/pedidos/:id` | Consulta |
| `POST` | `/api/pedidos/:id/cancelar` | Cancela e devolve ao estoque |
| `POST` | `/api/laboratorio` | Roda a disputa com as três estratégias |

## Decisões

- **`UPDATE` condicional em vez de `SELECT ... FOR UPDATE`.** Os dois são corretos. O primeiro faz tudo em uma ida ao banco e segura a trava por menos tempo.
- **SQL direto, sem ORM.** O assunto do projeto é o que o banco faz, então a consulta fica à vista.
- **Dinheiro em centavos, com número inteiro.** E o preço é copiado para o pedido, para que um reajuste não mude vendas antigas.
- **Só uma função altera a quantidade.** Ela também grava o histórico, então não há como mudar um sem o outro.
- **O laboratório usa uma tabela separada.** O código com defeito existe para demonstração e nunca toca no estoque real.

## O que ficou de fora

Login, reserva temporária de itens no carrinho e vários depósitos. A reserva seria o próximo passo para uma loja com checkout demorado.

## Tecnologias

TypeScript, Node.js 22, Express 5, PostgreSQL 16, Zod 4, React 19, Vite, Vitest, Docker e GitHub Actions.

---

Segundo de três projetos inspirados no vídeo [3 Projetos Que Eu Gostaria de Ver no GitHub de um Júnior](https://www.youtube.com/watch?v=WrtiYlSzXuI), do Loid Padre. Feito por [Willian Pimenta](https://www.linkedin.com/in/willian-rodrigues-dev). Licença MIT.
