# atualização geral novembro - gestão de custos

O módulo **Despesas operacionais** aparece na tela inicial e no menu dos painéis do a2mLOG. Usa o login do portal e exige o perfil administrador para consultar, lançar, autorizar e atualizar despesas.

## Filtros

Selecione a competência e combine os filtros de centro de custo, categoria, tipo e situação. A lista, os cards e o consolidado são atualizados juntos. A tabela consolidada mostra o volume de lançamentos e os valores pendentes, autorizados e realizados para cada combinação de centro de custo e categoria. Limpe os filtros para voltar aos totais mensais e ao orçamento geral.

No recorte, o previsto e o desvio consideram as linhas realizadas ou sem realização que têm valor previsto. O card de custo realizado inclui todas as despesas realizadas do recorte, inclusive as que não têm previsão cadastrada.

## Ativação

1. Aplique `supabase/despesas-operacionais.sql` no projeto Supabase que atende ao portal.
2. Execute a carga `historico-despesas-a2m-ate-novembro-2026.sql` no mesmo banco com acesso administrativo. O arquivo de dados financeiros é entregue à parte para uso no banco.
3. Confira março a novembro de 2026 no painel. A carga informa os totais por competência e pode ser repetida sem criar linhas duplicadas.

A origem do histórico é a aba de custos da operação de Belém. Cada linha traz a competência e a referência às células de origem. Custos com salários e benefícios foram consolidados. As linhas com valor planejado positivo e realizado igual a zero aparecem como **Sem realização**. O painel soma apenas as linhas com situação **Realizada**.

Em um portal já ativo, reaplique apenas `supabase/despesas-operacionais.sql` para habilitar os dois tipos de lançamento e o registro de correções.

## A partir de dezembro de 2026

1. Selecione a competência e registre o orçamento mensal aprovado, quando houver.
2. Use **Registrar despesa realizada** para uma despesa que já ocorreu. Use **Nova solicitação avulsa** quando ela ainda depender de autorização. Preencha data, centro de custo, categoria, descrição e valor. Inclua fornecedor, referência do comprovante e valor previsto quando disponíveis.
3. Se o valor ultrapassar o previsto, descreva a causa. Se houver uma ação acordada, registre a medida, o responsável e o prazo.
4. Em uma despesa pendente, use **Gerar solicitação**. Selecione **Salvar como PDF** na impressão do navegador. Registre no portal a decisão da gestão.
5. Após confirmar a execução da despesa autorizada, marque como **Realizada**. No fechamento, compare o realizado com o orçamento e acompanhe as ações em atraso.
6. Use **Editar** para corrigir um lançamento, inclusive sua data, centro de custo ou categoria. Informe o motivo ao corrigir os dados de um lançamento que já tenha decisão registrada ou conste como realizado. O banco registra a correção e o responsável. Uma solicitação autorizada que tenha seus dados corrigidos volta para autorização.
