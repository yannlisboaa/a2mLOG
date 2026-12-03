-- Aplicar junto à publicação do orçamento planejado + acréscimos.
-- Os R$ 24.844,68 aprovados em 03/12 já incluem R$ 825,00 de lançamentos.
-- Retira apenas o valor já contabilizado para a interface poder somá-lo uma vez.
update public.operational_expense_budgets
set amount = 24019.68
where period = date '2026-11-01'
  and amount = 24844.68
  and updated_at = timestamptz '2026-12-03 18:44:45.574289+00'
returning period, amount as orcamento_planejado;
