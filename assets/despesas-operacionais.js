(() => {
  const get = id => document.getElementById(id);
  const client = window.A2M_SUPABASE_CLIENT;
  const { setStatus, canPublish } = window.A2M_FEEDBACK;
  const expenseTable = "operational_expenses";
  const budgetTable = "operational_expense_budgets";
  const statuses = { pendente: "Pendente", autorizada: "Autorizada", recusada: "Recusada",
    realizada: "Realizada", sem_realizacao: "Sem realização" };
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const money = cents => currency.format(cents / 100);
  const cents = value => Math.round(Number(value) * 100);
  const date = value => value ? value.split("-").reverse().join("/") : "—";
  const localDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
  const period = get("period");
  const editor = get("editor");
  const form = get("editor-form");
  const fieldBox = get("fields");
  const save = form.querySelector("button[type=submit]");
  const notice = get("notice");
  const filters = ["unit", "category", "status"];
  const actionFields = [
    ["justification", "Justificativa", "textarea"],
    ["action_plan", "Plano de ação", "textarea"],
    ["action_owner", "Responsável pela ação"],
    ["action_due", "Prazo da ação", "date"],
    ["action_done", "Ação concluída", "checkbox"]
  ];
  const expenseFields = [
    ["incurred_on", "Data da despesa", "date", true],
    ["unit", "Unidade ou centro de custo", "text", true],
    ["category", "Categoria", "text", true],
    ["description", "Descrição", "textarea", true],
    ["supplier", "Fornecedor"], ["reference", "Referência do comprovante"],
    ["amount", "Valor da despesa (R$)", "number", true],
    ["expected_amount", "Valor previsto para a despesa (R$)", "number"]
  ];
  let rows = [];
  let budget = null;
  let editing = null;
  let request = 0;
  let busy = false;

  function node(tag, text, parent) {
    const item = document.createElement(tag);
    if (text != null) item.textContent = text;
    if (parent) parent.append(item);
    return item;
  }

  function button(parent, label, click) {
    const item = node("button", label, parent);
    item.type = "button";
    item.addEventListener("click", click);
    return item;
  }

  function showNotice(message, state = "idle") {
    setStatus(notice, message, state);
  }

  function nextMonth(month) {
    const [year, number] = month.split("-").map(Number);
    return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
  }

  function renderFilters() {
    for (const key of filters) {
      const select = get(key + "-filter");
      const selected = select.value;
      const values = key === "status" ? Object.keys(statuses) : [...new Set(rows.map(row => row[key]))].sort();
      select.replaceChildren(new Option("Todas", ""), ...values.map(value =>
        new Option(key === "status" ? statuses[value] : value, value)));
      if (values.includes(selected)) select.value = selected;
    }
  }

  function renderView() {
    const activeFilters = filters.map(key => [key, get(key + "-filter").value])
      .filter(([, value]) => value);
    const visible = rows.filter(row => activeFilters.every(([key, value]) => row[key] === value));
    const filtered = activeFilters.length > 0;
    get("clear-filters").disabled = !filtered;
    const count = visible.length === 1 ? "1 lançamento" : visible.length + " lançamentos";
    get("filter-summary").textContent = filtered
      ? count + " no recorte. O desvio compara as linhas realizadas ou sem realização que têm valor previsto."
      : count + " na competência. Os cards mostram o mês completo.";
    renderMetrics(visible, filtered);
    renderRows(visible);
  }

  function totalByStatus(items, status) {
    return items.reduce((sum, row) => sum + (row.status === status ? cents(row.amount) : 0), 0);
  }

  function renderMetrics(visible, filtered) {
    const metrics = get("metrics");
    metrics.replaceChildren();
    const actual = totalByStatus(visible, "realizada");
    const comparable = filtered ? visible.filter(row => row.expected_amount != null &&
      (row.status === "realizada" || row.status === "sem_realizacao")) : [];
    const planned = filtered
      ? (comparable.length ? comparable.reduce((sum, row) => sum + cents(row.expected_amount), 0) : null)
      : (budget ? cents(budget.amount) : null);
    const comparableActual = filtered ? totalByStatus(comparable, "realizada") : actual;
    const items = [
      [filtered ? "Previsto no recorte" : "Orçamento mensal", planned === null
        ? (filtered ? "Sem previsão comparável" : "Sem orçamento") : money(planned)],
      ["Custo realizado", money(actual)],
      [filtered ? "Desvio no recorte" : "Desvio do mês", planned === null ? "—" : money(comparableActual - planned)],
      ["Aguardando autorização", money(totalByStatus(visible, "pendente"))],
      ["Autorizado a realizar", money(totalByStatus(visible, "autorizada"))]
    ];
    for (const [label, value] of items) node("strong", value, node("div", label, metrics));
    if (!filtered && planned !== null && actual > planned && !budget.justification) {
      node("div", "Desvio mensal acima do orçamento. Registre a justificativa.", metrics);
    }
    if (!filtered && budget?.action_plan) {
      const status = budget.action_done ? "Concluído" : budget.action_due < localDate ? "Em atraso" : "Em aberto";
      node("strong", status, node("div", "Plano de ação do mês", metrics));
    }
  }

  function renderRows(visible) {
    const target = get("expenses");
    target.replaceChildren();
    for (const row of visible) {
      const tr = node("tr", null, target);
      const delta = row.expected_amount == null ? "—" : money(cents(row.amount) - cents(row.expected_amount));
      const plan = !row.action_plan ? "—" : row.action_done ? "Concluído"
        : row.action_due < localDate ? "Em atraso" : "Em aberto";
      const when = row.source_key ? row.incurred_on.slice(0, 7).split("-").reverse().join("/") : date(row.incurred_on);
      const values = [when, row.description, row.unit, row.category,
        money(cents(row.amount)), delta, statuses[row.status], plan];
      for (const value of values) node("td", value, tr);
      const actions = node("div", null, node("td", null, tr));
      actions.className = "actions";
      button(actions, "Abrir", () => openEditor("expense", row));
      if (row.status === "pendente") {
        button(actions, "Gerar solicitação", () => printRequest(row));
        button(actions, "Autorizar", () => advance(row, "autorizada"));
        button(actions, "Recusar", () => advance(row, "recusada"));
      }
      if (row.status === "autorizada") button(actions, "Marcar realizada", () => advance(row, "realizada"));
    }
    if (!visible.length) node("td", "Nenhum lançamento para os filtros selecionados.", node("tr", null, target)).colSpan = 9;
  }

  async function load(message = "") {
    const token = ++request;
    const month = period.value;
    const first = month + "-01";
    const table = get("expenses").closest(".panel");
    table.hidden = true;
    get("filters").hidden = true;
    get("metrics").replaceChildren();
    get("budget").disabled = true;
    get("create").disabled = true;
    if (!month || !period.checkValidity()) {
      showNotice("Selecione uma competência válida.");
      return;
    }
    showNotice("Consultando despesas e orçamento no banco de dados…", "busy");
    try {
      const items = [];
      const budgetQuery = client.from(budgetTable).select("*").eq("period", first).maybeSingle();
      for (let offset = 0; ; offset += 500) {
        const batch = await client.from(expenseTable).select("*")
          .gte("incurred_on", first).lt("incurred_on", nextMonth(month))
          .order("incurred_on", { ascending: false }).order("id").range(offset, offset + 499);
        if (token !== request) return;
        if (batch.error) throw batch.error;
        items.push(...batch.data);
        if (batch.data.length < 500) break;
      }
      const result = await budgetQuery;
      if (token !== request) return;
      if (result.error) throw result.error;
      rows = items;
      budget = result.data;
      renderFilters();
      renderView();
      get("budget").disabled = false;
      get("create").disabled = false;
      table.hidden = false;
      get("filters").hidden = false;
      showNotice(message || (items.length || budget ? "Competência carregada." : "Nenhum lançamento ou orçamento nesta competência."), items.length || budget || message ? "success" : "idle");
    } catch (error) {
      if (token === request) showNotice((message ? message + " " : "") + "Não foi possível carregar a competência. Selecione o período novamente para tentar.", "error");
    }
  }

  function openEditor(kind, row = null) {
    const locked = Boolean(row && kind === "expense" && row.status !== "pendente");
    editing = { kind, row, locked, month: period.value };
    get("editor-title").textContent = kind === "budget" ? "Orçamento e plano do mês"
      : row ? "Detalhes da despesa" : "Nova despesa";
    fieldBox.replaceChildren();
    get("error").textContent = "";
    const fields = kind === "budget" ? [["amount", "Orçamento mensal (R$)", "number", true]] : expenseFields;
    for (const [key, label, type = "text", required = false] of [...fields, ...actionFields]) {
      const group = node("label", key === "incurred_on" && row?.source_key ? "Início da competência histórica" : label, fieldBox);
      const input = node(type === "textarea" ? "textarea" : "input", null, group);
      if (type === "textarea") group.className = "wide";
      else input.type = type;
      input.name = key;
      input.required = required;
      input.disabled = locked && expenseFields.some(([field]) => field === key);
      if (type === "number") {
        input.step = "0.01";
        input.min = kind === "expense" && key === "amount" ? "0.01" : "0";
        input.max = "999999999999.99";
      }
      if (key === "description") input.maxLength = 2000;
      if (key === "category" || key === "unit") input.maxLength = 100;
      if (type === "checkbox") input.checked = Boolean(row?.[key]);
      else input.value = row?.[key] ?? (key === "incurred_on" ? (localDate.startsWith(editing.month) ? localDate : editing.month + "-01") : "");
    }
    if (locked && row.decided_at) {
      node("p", "Decisão registrada em " + new Date(row.decided_at).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" }), fieldBox).className = "wide";
    }
    editor.showModal();
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const { kind, row, locked, month } = editing;
    const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim() || null]));
    values.action_done = Boolean(values.action_done);
    if (values.action_plan && (!values.action_owner || !values.action_due)) {
      get("error").textContent = "Informe responsável e prazo para o plano de ação.";
      return;
    }
    if (values.action_done && !values.action_plan) {
      get("error").textContent = "Informe o plano antes de marcar a ação como concluída.";
      return;
    }
    if (kind === "expense" && !locked) {
      if (!values.incurred_on?.startsWith(month) || !values.unit || !values.category || !values.description) {
        get("error").textContent = "Preencha unidade, categoria, descrição e uma data da competência selecionada.";
        return;
      }
      if (values.expected_amount != null && cents(values.amount) > cents(values.expected_amount) && !values.justification) {
        get("error").textContent = "Justifique o valor acima do previsto.";
        return;
      }
    }
    if (kind === "budget" && totalByStatus(rows, "realizada") > cents(values.amount) && !values.justification) {
      get("error").textContent = "Justifique o custo realizado acima do orçamento do mês.";
      return;
    }
    busy = true;
    save.disabled = true;
    get("error").textContent = "";
    setStatus(get("save-status"), "Salvando no banco de dados…", "busy");
    try {
      let query;
      if (kind === "budget" && row) query = client.from(budgetTable).update(values)
        .eq("period", row.period).eq("updated_at", row.updated_at);
      else if (kind === "budget") query = client.from(budgetTable).insert({ ...values, period: month + "-01" });
      else if (row) query = client.from(expenseTable).update(values).eq("id", row.id).eq("updated_at", row.updated_at);
      else query = client.from(expenseTable).insert(values);
      const { data, error } = await query.select().maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("O lançamento foi alterado em outra sessão. Feche o formulário e recarregue a competência.");
      editor.close();
      await load("Registro salvo com sucesso.");
    } catch (error) {
      get("error").textContent = "Não foi possível salvar. " + error.message;
    } finally {
      setStatus(get("save-status"), "");
      save.disabled = false;
      busy = false;
    }
  }

  async function advance(row, status) {
    if (busy || !window.confirm("Registrar a situação " + statuses[status] + " para esta despesa?")) return;
    busy = true;
    showNotice("Atualizando a situação da despesa no banco de dados…", "busy");
    try {
      const { data, error } = await client.from(expenseTable).update({ status })
        .eq("id", row.id).eq("updated_at", row.updated_at).select("id").maybeSingle();
      if (error) throw error;
      if (!data) {
        await load("O lançamento mudou em outra sessão. Revise a situação antes de continuar.");
        return;
      }
      await load("Situação atualizada.");
    } catch (error) {
      showNotice("Não foi possível atualizar a despesa. " + error.message, "error");
    } finally {
      busy = false;
    }
  }

  function printRequest(row) {
    const article = get("documento");
    article.replaceChildren();
    node("p", "A2M Distribuidora · a2mLOG", article);
    node("h1", "Solicitação de autorização de despesa", article);
    const details = [
      ["Protocolo", row.id], ["Emissão", date(localDate)], ["Data da despesa", date(row.incurred_on)],
      ["Unidade ou centro de custo", row.unit], ["Categoria", row.category],
      ["Fornecedor", row.supplier], ["Referência do comprovante", row.reference],
      ["Valor solicitado", money(cents(row.amount))],
      ["Valor previsto", row.expected_amount == null ? null : money(cents(row.expected_amount))],
      ["Desvio", row.expected_amount == null ? null : money(cents(row.amount) - cents(row.expected_amount))],
      ["Descrição", row.description], ["Justificativa", row.justification], ["Plano de ação", row.action_plan],
      ["Responsável pela ação", row.action_owner], ["Prazo da ação", row.action_due ? date(row.action_due) : null]
    ];
    for (const [label, value] of details) {
      if (value == null) continue;
      const line = node("p", null, article);
      node("strong", label + " — ", line);
      line.append(document.createTextNode(value));
    }
    node("h2", "Decisão da gestão", article);
    node("p", "☐ Autorizada     ☐ Recusada", article);
    node("p", "Responsável _______________________________________  Data ____/____/______", article);
    node("p", "Assinatura ____________________________________________________________", article);
    document.body.classList.add("imprimir");
    try { window.print(); } finally { document.body.classList.remove("imprimir"); }
  }

  async function start() {
    const session = await window.A2M_AUTH_READY;
    if (!session || !client) return;
    const admin = await canPublish(client, session);
    if (!admin) return showNotice("Este módulo está disponível para administradores do a2mLOG.", "idle");
    period.value = localDate.slice(0, 7);
    get("workspace").hidden = false;
    period.addEventListener("change", () => load());
    for (const key of filters) get(key + "-filter").addEventListener("change", renderView);
    get("clear-filters").addEventListener("click", () => {
      for (const key of filters) get(key + "-filter").value = "";
      renderView();
    });
    get("create").addEventListener("click", () => openEditor("expense"));
    get("budget").addEventListener("click", () => openEditor("budget", budget));
    get("close").addEventListener("click", () => { if (!busy) editor.close(); });
    editor.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
    form.addEventListener("submit", submit);
    await load();
  }

  start().catch(error => {
    console.error("Falha ao verificar o acesso a Despesas", error);
    showNotice("Não foi possível validar seu acesso. Atualize a página para tentar novamente.", "error");
  });
})();
