CREATE TABLE produtos (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku             TEXT        NOT NULL UNIQUE,
  nome            TEXT        NOT NULL,
  preco_centavos  INT         NOT NULL CHECK (preco_centavos >= 0),
  -- Última barreira: mesmo que o código erre, o banco recusa estoque negativo.
  quantidade      INT         NOT NULL DEFAULT 0 CHECK (quantidade >= 0),
  estoque_minimo  INT         NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0),
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE pedidos (
  id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente             TEXT        NOT NULL,
  status              TEXT        NOT NULL DEFAULT 'confirmado' CHECK (status IN ('confirmado', 'cancelado')),
  total_centavos      BIGINT      NOT NULL DEFAULT 0,
  chave_idempotencia  TEXT UNIQUE,
  assinatura_corpo    TEXT,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelado_em        TIMESTAMPTZ
);

CREATE TABLE itens_pedido (
  pedido_id       BIGINT NOT NULL REFERENCES pedidos (id),
  produto_id      BIGINT NOT NULL REFERENCES produtos (id),
  quantidade      INT    NOT NULL CHECK (quantidade > 0),
  preco_centavos  INT    NOT NULL,
  PRIMARY KEY (pedido_id, produto_id)
);

-- Livro-razão: toda mudança de quantidade deixa uma linha aqui.
-- A soma das movimentações de um produto é sempre igual à quantidade dele.
CREATE TABLE movimentacoes (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  produto_id  BIGINT      NOT NULL REFERENCES produtos (id),
  tipo        TEXT        NOT NULL CHECK (tipo IN ('entrada', 'venda', 'cancelamento')),
  quantidade  INT         NOT NULL CHECK (quantidade <> 0),
  saldo       INT         NOT NULL,
  pedido_id   BIGINT REFERENCES pedidos (id),
  motivo      TEXT,
  criada_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX movimentacoes_produto_idx ON movimentacoes (produto_id, id DESC);
CREATE INDEX pedidos_criado_idx ON pedidos (criado_em DESC);
