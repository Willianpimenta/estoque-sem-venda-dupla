-- Tabela isolada para demonstrar a falha de concorrência sem tocar no estoque real.
-- De propósito, não tem CHECK: a ideia é deixar o erro aparecer.
CREATE TABLE laboratorio (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quantidade  INT NOT NULL
);
