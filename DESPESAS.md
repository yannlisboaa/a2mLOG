# atualização geral novembro - gestão de custos

O módulo **Despesas operacionais** aparece na tela inicial e no menu dos painéis do a2mLOG. Usa o login do portal e exige o perfil administrador para consultar, lançar, autorizar e atualizar despesas.

## Filtros

Selecione a competência e combine os filtros de centro de custo, categoria, tipo e situação. A lista, os cards e o consolidado são atualizados juntos. A tabela consolidada mostra o volume de lançamentos e os valores pendentes, autorizados e realizados para cada combinação de centro de custo e categoria. Limpe os filtros para voltar aos totais mensais e ao orçamento geral.

No recorte, o previsto e o desvio consideram as linhas realizadas ou sem realização que têm valor previsto. O card de custo realizado inclui todas as despesas realizadas do recorte, inclusive as que não têm previsão cadastrada. Alterne entre **Tabela** e **Dashboard** mantendo os mesmos filtros.

## Orçamento da competência

Cadastre o **Orçamento planejado** em **Orçamento e plano do mês**. O **Orçamento aprovado** soma esse valor aos previstos positivos dos lançamentos da competência. O formulário mostra os acréscimos, o total e os lançamentos que compõem a soma. Despesas diretas, solicitações avulsas e planejamentos semanais entram no cálculo a partir do lançamento. Recusas e cancelamentos retiram o valor previsto da soma. A carga histórica já está representada no orçamento planejado.

O painel recalcula o consumo, o saldo disponível e o saldo após autorizações a cada lançamento, edição ou mudança de situação. O saldo disponível é o orçamento aprovado menos o custo realizado. O saldo após autorizações também desconta os valores autorizados a realizar. Os filtros detalham o recorte e os saldos continuam mostrando a competência inteira.

Publique esta versão junto com `supabase/orcamento-planejado-novembro-2026.sql`. O ajuste pontual separa os R$ 825,00 de lançamentos que já estavam incluídos no orçamento aprovado de novembro/2026 e preserva o total de R$ 24.844,68 na transição.

## Evolução mensal

Abra **Evolução mensal** e selecione 3, 6 ou 12 meses até a competência escolhida. O gráfico e a tabela comparam o orçamento aprovado, o custo realizado, o saldo e a variação frente ao mês anterior. Use **Abrir mês** para conferir os lançamentos da competência.

Para revisar o orçamento vigente, selecione o mês atual e compare o valor aprovado com a média do realizado e com o último mês anterior com histórico. A média considera as competências anteriores com registros de realização ou de custo histórico sem execução. O mês vigente é parcial e fica fora dessa média. Use **Orçamento e plano do mês** para registrar o valor definido pela gestão.

## Categorias, centros de custo e fornecedores

Os três campos usam menus suspensos compartilhados entre as competências. Os lançamentos existentes alimentam as listas iniciais. Use **Novo centro de custo**, **Nova categoria** ou **Novo fornecedor** no próprio formulário. Após **Cadastrar**, o item é selecionado no lançamento atual e fica disponível para os próximos. Diferenças apenas de maiúsculas, minúsculas e espaçamento reaproveitam o cadastro existente.

Centro de custo e categoria são obrigatórios. Se a despesa ainda não tiver fornecedor, mantenha **Sem fornecedor**. No planejamento semanal, o fornecedor selecionado é sugerido no registro da execução.

## Planejamento semanal

1. Selecione uma data de referência para abrir a semana de segunda a domingo, inclusive quando ela atravessar duas competências.
2. Em **Planejar despesa**, registre a data prevista, o centro de custo, a categoria, a descrição, o destino quando aplicável, o responsável e o valor previsto.
3. Revise o lançamento na tabela semanal. Use **Validar e autorizar** para comprometer o valor previsto ou **Recusar** para encerrar o planejamento.
4. Use **Registrar execução** para informar a data e o custo efetivos no próprio registro. Se o custo ultrapassar o previsto, informe a justificativa. Uma execução em outra competência consome o orçamento da data efetiva e aparece na semana da programação original.
5. Use **Cancelar** com justificativa para liberar o valor de uma despesa autorizada que deixou de ser necessária.

## Relatórios

- **Exportar relatório PDF** inclui o orçamento da competência, o consolidado e os lançamentos dos filtros ativos.
- **Exportar semana em PDF** inclui os totais e a programação da semana selecionada, com situação, destino, responsável e valores.
- **Gerar solicitação** mantém o documento individual de autorização das solicitações avulsas.

Escolha **Salvar como PDF** na janela de impressão do navegador.

## Ativação

1. Aplique `supabase/despesas-operacionais.sql` no projeto Supabase que atende ao portal.
2. Execute a carga `historico-despesas-a2m-ate-novembro-2026.sql` no mesmo banco com acesso administrativo. O arquivo de dados financeiros é entregue à parte para uso no banco.
3. Confira março a novembro de 2026 no painel. A carga informa os totais por competência e pode ser repetida sem criar linhas duplicadas.

A origem do histórico é a aba de custos da operação de Belém. Cada linha traz a competência e a referência às células de origem. Custos com salários e benefícios foram consolidados. As linhas com valor planejado positivo e realizado igual a zero aparecem como **Sem realização**. O painel soma apenas as linhas com situação **Realizada**.

Em um portal já ativo, aplique `supabase/despesas-operacionais.sql` antes de publicar os arquivos atualizados. A migração é repetível e preserva os lançamentos e orçamentos existentes. A carga histórica só é necessária quando esses dados ainda precisam ser importados.

Valide primeiro em ambiente de teste com uma conta administradora. Cadastre um orçamento, planeje um item, autorize, execute com data e valor efetivos e confira o saldo. Teste também a recusa ou o cancelamento, os relatórios em PDF e o bloqueio de acesso de uma conta sem perfil administrador antes de liberar o fluxo para a operação.

## A partir de dezembro de 2026

1. Selecione a competência e registre o orçamento mensal aprovado, quando houver.
2. Use **Registrar despesa realizada** para uma despesa que já ocorreu. Use **Nova solicitação avulsa** quando ela ainda depender de autorização. Preencha data, centro de custo, categoria, descrição e valor. Inclua fornecedor, referência do comprovante e valor previsto quando disponíveis.
3. Se o valor ultrapassar o previsto, descreva a causa. Se houver uma ação acordada, registre a medida, o responsável e o prazo.
4. Em uma despesa pendente, use **Gerar solicitação**. Selecione **Salvar como PDF** na impressão do navegador. Registre no portal a decisão da gestão.
5. Após confirmar a execução da despesa autorizada, marque como **Realizada**. No fechamento, compare o realizado com o orçamento e acompanhe as ações em atraso.
6. Use **Editar** para corrigir um lançamento, inclusive sua data, centro de custo ou categoria. Informe o motivo ao corrigir os dados de um lançamento que já tenha decisão registrada ou conste como realizado. O banco registra a correção e o responsável. Uma solicitação autorizada que tenha seus dados corrigidos volta para autorização.
