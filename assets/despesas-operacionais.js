(() => {
  const get = id => document.getElementById(id);
  const client = window.A2M_SUPABASE_CLIENT;
  const { setStatus, canPublish } = window.A2M_FEEDBACK;
  const expenseTable = "operational_expenses";
  const budgetTable = "operational_expense_budgets";
  const optionTable = "operational_expense_options";
  const optionKinds = {
    unit: { add: "Novo centro de custo", max: 100 },
    category: { add: "Nova categoria", max: 100 },
    supplier: { add: "Novo fornecedor", max: 200 }
  };
  const statuses = { planejada: "A validar", pendente: "Pendente", autorizada: "Autorizada", recusada: "Recusada", cancelada: "Cancelada",
    realizada: "Realizada", sem_realizacao: "Sem realização" };
  const types = { weekly: "Planejamento semanal", request: "Solicitação avulsa", direct: "Despesa direta", historical: "Carga histórica" };
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const money = cents => currency.format(cents / 100);
  const cents = value => Math.round(Number(value) * 100);
  const date = value => value ? value.split("-").reverse().join("/") : "—";
  const monthLabel = value => value.split("-").reverse().join("/");
  const percentage = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const localDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
  const currentMonth = localDate.slice(0, 7);
  const period = get("period");
  const weekDate = get("week-date");
  const editor = get("editor");
  const form = get("editor-form");
  const fieldBox = get("fields");
  const save = form.querySelector("button[type=submit]");
  const notice = get("notice");
  const filters = ["unit", "category", "type", "status"];
  const classification = ["unit", "category"];
  const summaryStatuses = ["pendente", "autorizada", "realizada"];
  const budgetStatuses = ["planejada", ...summaryStatuses];
  const groupKey = value => value.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  const actionFields = [
    ["justification", "Justificativa", "textarea"],
    ["action_plan", "Plano de ação", "textarea"],
    ["action_owner", "Responsável pela ação"],
    ["action_due", "Prazo da ação", "date"],
    ["action_done", "Ação concluída", "checkbox"]
  ];
  const expenseFields = [
    ["incurred_on", "Data da despesa", "date", true],
    ["unit", "Centro de custo", "text", true],
    ["category", "Categoria", "text", true],
    ["description", "Descrição", "textarea", true],
    ["supplier", "Fornecedor"], ["reference", "Referência do comprovante"],
    ["amount", "Valor da despesa (R$)", "number", true],
    ["expected_amount", "Valor previsto para a despesa (R$)", "number"]
  ];
  const planFields = [
    ["planned_on", "Data prevista", "date", true],
    ...expenseFields.slice(1, 4),
    expenseFields[4],
    ["planned_destination", "Destino / filial"],
    ["planned_owner", "Responsável pela movimentação", "text", true],
    ["expected_amount", "Valor previsto (R$)", "number", true]
  ];
  const executionFields = [expenseFields[0], expenseFields[4], expenseFields[5], expenseFields[6]];
  let rows = [];
  let weekRows = [];
  let week = null;
  let visibleRows = [];
  let view = "table";
  let monthReady = false;
  let weekRequest = 0;
  let historyRequest = 0;
  const labels = {};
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

  function shiftMonth(month, offset) {
    const [year, number] = month.split("-").map(Number);
    return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
  }

  function weekBounds(value) {
    const first = new Date(value + "T00:00:00Z");
    first.setUTCDate(first.getUTCDate() - (first.getUTCDay() + 6) % 7);
    const last = new Date(first);
    last.setUTCDate(last.getUTCDate() + 6);
    return { start: first.toISOString().slice(0, 10), end: last.toISOString().slice(0, 10) };
  }

  async function readExpenses(buildQuery, sortColumn, ascending, columns = "*") {
    const items = [];
    for (let offset = 0; ; offset += 500) {
      const query = buildQuery(client.from(expenseTable).select(columns));
      const { data, error } = await query.order(sortColumn, { ascending }).order("id").range(offset, offset + 499);
      if (error) throw error;
      items.push(...data);
      if (data.length < 500) return items;
    }
  }

  function expenseType(row) {
    return { ...row, type: row.source_key ? "historical" : row.entry_type };
  }

  function renderFilters() {
    for (const key of classification) {
      labels[key] = new Map();
      for (const row of rows) {
        const normalized = groupKey(row[key]);
        if (!labels[key].has(normalized)) labels[key].set(normalized, row[key].trim());
      }
    }
    for (const key of filters) {
      const select = get(key + "-filter");
      const selected = select.value;
      const options = labels[key] ? [...labels[key]].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
        : Object.entries(key === "type" ? types : statuses);
      select.replaceChildren(new Option("Todos", ""), ...options.map(([value, label]) => new Option(label, value)));
      if (options.some(([value]) => value === selected)) select.value = selected;
    }
  }

  function renderView() {
    if (!monthReady) return;
    const activeFilters = filters.map(key => [key, get(key + "-filter").value])
      .filter(([, value]) => value);
    const visible = rows.filter(row => activeFilters.every(([key, value]) =>
      (labels[key] ? groupKey(row[key]) : row[key]) === value));
    const filtered = activeFilters.length > 0;
    visibleRows = visible;
    get("clear-filters").disabled = !filtered;
    const count = visible.length === 1 ? "1 lançamento" : visible.length + " lançamentos";
    get("filter-summary").textContent = filtered
      ? count + " no recorte. O desvio compara as linhas realizadas ou sem realização que têm valor previsto."
      : count + " na competência.";
    renderMetrics(visible, filtered);
    renderGroups(visible);
    renderRows(visible);
    renderDashboard(visible);
    applyView();
  }

  function applyView() {
    const showingHistory = view === "history";
    for (const mode of ["table", "dashboard", "history"]) {
      get("view-" + mode).setAttribute("aria-pressed", String(view === mode));
    }
    get("dashboard").hidden = !monthReady || view !== "dashboard";
    get("history").hidden = !monthReady || !showingHistory;
    for (const id of ["filters", "metrics", "export-report"]) get(id).hidden = !monthReady || showingHistory;
    for (const id of ["expense-list", "cost-summary"]) get(id).hidden = !monthReady || view !== "table";
  }

  function historyMonths(end, count) {
    return Array.from({ length: count }, (_, index) => shiftMonth(end, index - count + 1))
      .filter(month => month >= period.min);
  }

  function renderHistory(months, expenses, budgets) {
    const totals = new Map();
    const additions = new Map();
    for (const row of expenses) {
      const month = row.incurred_on.slice(0, 7);
      if (row.status === "realizada" || row.status === "sem_realizacao") {
        const amount = row.status === "realizada" ? cents(row.amount) : 0;
        totals.set(month, (totals.get(month) ?? 0) + amount);
      }
      if (addsToBudget(row)) {
        additions.set(month, (additions.get(month) ?? 0) + cents(row.expected_amount));
      }
    }
    const planned = new Map(budgets.map(row => [row.period.slice(0, 7), cents(row.amount)]));
    const series = months.map(month => ({
      month, actual: totals.get(month), budget: approvedBudget(planned.get(month) ?? null, additions.get(month) ?? 0)
    }));
    const reference = series.at(-1);
    const baseline = series.filter(item => item.month < reference.month && item.month < currentMonth && item.actual != null);
    const average = baseline.length ? Math.round(baseline.reduce((sum, item) => sum + item.actual, 0) / baseline.length) : null;
    const last = baseline.at(-1);
    const metrics = get("history-metrics");
    metrics.replaceChildren();
    const amountLabel = amount => amount == null ? "—" : money(amount);
    const indicators = [
      ["Média do realizado nos meses anteriores", amountLabel(average)],
      [last ? "Último realizado anterior · " + monthLabel(last.month) : "Último realizado anterior", amountLabel(last?.actual)],
      ["Orçamento de " + monthLabel(reference.month), amountLabel(reference.budget)],
      ["Orçamento menos média histórica", amountLabel(reference.budget == null || average == null
        ? null : reference.budget - average)]
    ];
    for (const [label, value] of indicators) node("strong", value, node("div", label, metrics));
    const basis = baseline.length ? "Meses usados na média: " + baseline.map(item => monthLabel(item.month)).join(", ") + "."
      : "O período selecionado não tem histórico anterior para calcular a média.";
    get("history-basis").textContent = basis + " O mês vigente é parcial. O traço indica valor indisponível ou comparação sem base.";

    const chart = get("history-chart");
    const table = get("history-rows");
    chart.replaceChildren();
    table.replaceChildren();
    const max = series.reduce((largest, item) => Math.max(largest, item.budget ?? 0, item.actual ?? 0), 1);
    for (const [index, item] of series.entries()) {
      const label = monthLabel(item.month);
      const chartRow = node("div", null, chart);
      chartRow.className = "history-row";
      node("span", label, chartRow);
      const bars = node("div", null, chartRow);
      bars.className = "history-bars";
      for (const key of ["budget", "actual"]) {
        const track = node("span", null, bars);
        track.className = "chart-track";
        const fill = node("span", null, track);
        fill.className = key === "actual" ? "chart-fill actual" : "chart-fill";
        fill.style.width = ((item[key] ?? 0) * 100 / max) + "%";
      }

      const previousActual = series[index - 1]?.actual;
      const variation = previousActual > 0 && item.actual != null
        ? percentage.format((item.actual - previousActual) * 100 / previousActual) + "%" : "—";
      const balance = item.actual == null || item.budget == null ? null : item.budget - item.actual;
      const tr = node("tr", null, table);
      const heading = node("th", label, tr);
      heading.scope = "row";
      if (item.month === currentMonth) node("span", "Em andamento", heading).className = "history-current";
      node("td", amountLabel(item.budget), tr).className = "num";
      node("td", amountLabel(item.actual), tr).className = "num";
      node("td", amountLabel(balance), tr).className = balance < 0 ? "num history-over" : "num";
      node("td", variation, tr).className = "num";
      const details = button(node("td", null, tr), "Abrir mês", () => {
        view = "table";
        for (const key of filters) get(key + "-filter").value = "";
        period.focus();
        if (period.value === item.month) renderView();
        else {
          period.value = item.month;
          period.dispatchEvent(new Event("change"));
        }
      });
      details.setAttribute("aria-label", "Abrir lançamentos de " + label);
    }
  }

  async function loadHistory() {
    const token = ++historyRequest;
    const end = period.value;
    const months = historyMonths(end, Number(get("history-size").value));
    const first = months[0] + "-01";
    const after = shiftMonth(end, 1) + "-01";
    const feedback = get("history-status");
    get("history-results").hidden = true;
    get("history-retry").hidden = true;
    setStatus(feedback, "Consultando o histórico mensal…", "busy");
    try {
      const [expenses, budgets] = await Promise.all([
        readExpenses(query => query.gte("incurred_on", first).lt("incurred_on", after)
          .in("status", [...budgetStatuses, "sem_realizacao"]), "incurred_on", true,
        "incurred_on,status,amount,expected_amount,entry_type,source_key"),
        client.from(budgetTable).select("period,amount").gte("period", first).lt("period", after)
      ]);
      if (token !== historyRequest || period.value !== end || view !== "history") return;
      if (budgets.error) throw budgets.error;
      renderHistory(months, expenses, budgets.data);
      get("history-results").hidden = false;
      setStatus(feedback, expenses.length || budgets.data.length ? "" : "Sem lançamentos realizados ou orçamentos no período.");
    } catch {
      if (token !== historyRequest || period.value !== end || view !== "history") return;
      setStatus(feedback, "Não foi possível carregar a evolução mensal.", "error");
      get("history-retry").hidden = false;
    }
  }

  function totalByStatus(items, status) {
    return items.reduce((sum, row) => sum + (row.status === status ? cents(row.amount) : 0), 0);
  }

  function groupedExpenses(visible) {
    const groups = new Map();
    for (const row of visible) {
      const unit = labels.unit.get(groupKey(row.unit));
      const category = labels.category.get(groupKey(row.category));
      const key = JSON.stringify([unit, category]);
      if (!groups.has(key)) groups.set(key, { unit, category, rows: [] });
      groups.get(key).rows.push(row);
    }
    return [...groups.values()].sort((a, b) =>
      a.unit.localeCompare(b.unit, "pt-BR") || a.category.localeCompare(b.category, "pt-BR"));
  }

  function renderGroups(visible) {
    const body = get("cost-groups");
    const foot = get("cost-total");
    body.replaceChildren();
    foot.replaceChildren();
    if (!visible.length) {
      node("td", "Nenhum valor para agrupar no recorte.", node("tr", null, body)).colSpan = 6;
      return;
    }
    const addTotals = (tr, items) => {
      node("td", items.length.toLocaleString("pt-BR"), tr).className = "num";
      for (const status of summaryStatuses) {
        node("td", money(totalByStatus(items, status)), tr).className = "num";
      }
    };
    for (const group of groupedExpenses(visible)) {
      const tr = node("tr", null, body);
      node("td", group.unit, tr);
      node("td", group.category, tr);
      addTotals(tr, group.rows);
    }
    const total = node("tr", null, foot);
    const totalLabel = node("th", "Total do recorte", total);
    totalLabel.colSpan = 2;
    totalLabel.scope = "row";
    addTotals(total, visible);
  }

  function addsToBudget(row) {
    return row.entry_type != null && !row.source_key && budgetStatuses.includes(row.status)
      && cents(row.expected_amount) > 0;
  }

  function approvedBudget(planned, additions) {
    return planned === null && additions === 0 ? null : (planned ?? 0) + additions;
  }

  function monthlyBudget(planned = budget ? cents(budget.amount) : null) {
    const additions = rows.filter(addsToBudget).reduce((sum, row) => sum + cents(row.expected_amount), 0);
    const approved = approvedBudget(planned, additions);
    const actual = totalByStatus(rows, "realizada");
    const committed = totalByStatus(rows, "autorizada");
    const balance = approved === null ? null : approved - actual;
    return { planned, additions, approved, actual, committed, balance };
  }

  function budgetCards() {
    const { approved, actual, committed, balance } = monthlyBudget();
    return [
      ["Orçamento aprovado", approved === null ? "Sem orçamento" : money(approved)],
      ["Consumido no mês", money(actual)],
      ["Autorizado a realizar", money(committed)],
      ["Saldo disponível", balance === null ? "—" : money(balance)],
      ["Saldo após autorizações", balance === null ? "—" : money(balance - committed)]
    ];
  }

  function renderBudget() {
    const target = get("budget-metrics");
    target.replaceChildren();
    for (const [label, value] of budgetCards()) node("strong", value, node("div", label, target));
    const { approved, actual, balance } = monthlyBudget();
    const progress = get("budget-progress");
    const usage = get("budget-usage");
    progress.hidden = !(approved > 0);
    progress.value = approved > 0 ? Math.min(100, actual * 100 / approved) : 0;
    const percent = approved > 0 ? percentage.format(actual * 100 / approved) + "% do orçamento consumido." : "";
    const alert = balance < 0 ? " Custo realizado acima do orçamento."
      + (budget?.justification ? "" : " Registre a justificativa.") : "";
    usage.textContent = (percent + alert).trim();
    usage.classList.toggle("budget-alert", balance < 0);
    usage.hidden = !usage.textContent;
  }

  function renderMetrics(visible, filtered) {
    const metrics = get("metrics");
    metrics.replaceChildren();
    const actual = totalByStatus(visible, "realizada");
    const comparable = filtered ? visible.filter(row => row.expected_amount != null &&
      (row.status === "realizada" || row.status === "sem_realizacao")) : [];
    const planned = comparable.length ? comparable.reduce((sum, row) => sum + cents(row.expected_amount), 0) : null;
    const comparableActual = totalByStatus(comparable, "realizada");
    const items = [
      ["Planejado a validar", money(totalByStatus(visible, "planejada"))],
      ["Aguardando autorização", money(totalByStatus(visible, "pendente"))]
    ];
    if (filtered) items.push(
      ["Previsto comparável no recorte", planned === null ? "—" : money(planned)],
      ["Realizado no recorte", money(actual)],
      ["Desvio no recorte", planned === null ? "—" : money(comparableActual - planned)],
      ["Autorizado no recorte", money(totalByStatus(visible, "autorizada"))]
    );
    for (const [label, value] of items) node("strong", value, node("div", label, metrics));
    if (!filtered && budget?.action_plan) {
      const status = budget.action_done ? "Concluído" : budget.action_due < localDate ? "Em atraso" : "Em aberto";
      node("strong", status, node("div", "Plano de ação do mês", metrics));
    }
  }

  function renderDashboard(visible) {
    const target = get("charts");
    target.replaceChildren();
    const chart = (title, items, actual = false) => {
      const panel = node("section", null, target);
      node("h3", title, panel);
      const max = items.reduce((largest, [, amount]) => Math.max(largest, amount), 1);
      for (const [label, amount] of items) {
        const line = node("div", null, panel);
        line.className = "chart-row";
        const caption = node("div", null, line);
        caption.className = "chart-label";
        node("span", label, caption);
        node("strong", money(amount), caption);
        const track = node("span", null, line);
        track.className = "chart-track";
        track.setAttribute("aria-hidden", "true");
        const bar = node("span", null, track);
        bar.className = actual ? "chart-fill actual" : "chart-fill";
        bar.style.width = (amount * 100 / max) + "%";
      }
      if (!items.length) node("p", "Sem despesas realizadas no recorte.", panel);
    };
    chart("Valores por situação", ["planejada", ...summaryStatuses].map(status =>
      [statuses[status], totalByStatus(visible, status)]));
    for (const [key, title] of [["category", "Realizado por categoria"], ["unit", "Realizado por centro de custo"]]) {
      const totals = new Map();
      for (const row of visible) {
        if (row.status !== "realizada") continue;
        const label = labels[key].get(groupKey(row[key]));
        totals.set(label, (totals.get(label) ?? 0) + cents(row.amount));
      }
      chart(title, [...totals].sort((a, b) => b[1] - a[1]), true);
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
      const values = [when, row.description, row.unit, row.category, types[row.type],
        money(cents(row.amount)), delta, statuses[row.status], plan];
      for (const value of values) node("td", value, tr);
      const actions = node("div", null, node("td", null, tr));
      actions.className = "actions";
      if (row.type === "weekly") {
        renderPlanActions(actions, row);
        continue;
      }
      button(actions, "Editar", () => openEditor("expense", row));
      if (row.status === "pendente") {
        button(actions, "Gerar solicitação", () => printRequest(row));
        button(actions, "Autorizar", () => advance(row, "autorizada"));
        button(actions, "Recusar", () => advance(row, "recusada"));
      }
      if (row.status === "autorizada") button(actions, "Marcar realizada", () => advance(row, "realizada"));
    }
    if (!visible.length) node("td", "Nenhum lançamento para os filtros selecionados.", node("tr", null, target)).colSpan = 10;
  }

  function renderPlanActions(actions, row) {
    if (row.status === "planejada") {
      button(actions, "Editar", () => openEditor("plan", row));
      button(actions, "Validar e autorizar", () => advance(row, "autorizada"));
      button(actions, "Recusar", () => advance(row, "recusada"));
    }
    if (row.status === "autorizada") {
      button(actions, "Registrar execução", () => openEditor("execution", row));
      button(actions, "Cancelar", () => openEditor("cancel", row));
    }
    if (row.status === "realizada") button(actions, "Editar execução", () => openEditor("expense", row));
  }

  function weeklyCards() {
    const active = weekRows.filter(row => row.status !== "recusada" && row.status !== "cancelada");
    const pending = active.filter(row => row.status === "planejada");
    const planned = active.reduce((sum, row) => sum + cents(row.expected_amount), 0);
    return [
      ["A validar", String(pending.length)],
      ["Previsão da semana", money(planned)],
      ["Autorizado a realizar", money(totalByStatus(active, "autorizada"))],
      ["Realizado das despesas planejadas", money(totalByStatus(active, "realizada"))]
    ];
  }

  function weeklyValues(row) {
    return [
      date(row.planned_on), row.description, row.unit + " / " + row.category,
      row.planned_destination || "—", row.planned_owner, money(cents(row.expected_amount)),
      row.status === "realizada" ? money(cents(row.amount)) + " · " + date(row.incurred_on) : "—",
      statuses[row.status]
    ];
  }

  async function loadWeek() {
    const token = ++weekRequest;
    const feedback = get("week-notice");
    get("week-content").hidden = true;
    for (const id of ["export-week", "create-plan"]) get(id).disabled = true;
    if (!weekDate.value || !weekDate.checkValidity()) {
      setStatus(feedback, "Selecione uma data válida para consultar a semana.");
      return;
    }
    const bounds = weekBounds(weekDate.value);
    const label = date(bounds.start) + " a " + date(bounds.end);
    setStatus(feedback, "Consultando planejamento semanal.", "busy");
    try {
      const items = await readExpenses(query => query.gte("planned_on", bounds.start).lte("planned_on", bounds.end),
        "planned_on", true);
      if (token !== weekRequest) return;
      weekRows = items.map(expenseType);
      week = bounds;
      const target = get("week-rows");
      target.replaceChildren();
      const metrics = get("week-metrics");
      metrics.replaceChildren();
      for (const [title, value] of weeklyCards()) node("span", title + " · " + value, metrics);
      for (const row of weekRows) {
        const tr = node("tr", null, target);
        for (const value of weeklyValues(row)) node("td", value, tr);
        const actions = node("div", null, node("td", null, tr));
        actions.className = "actions";
        renderPlanActions(actions, row);
      }
      if (!items.length) node("td", "Nenhuma despesa planejada nesta semana.", node("tr", null, target)).colSpan = 9;
      get("week-content").hidden = false;
      for (const id of ["export-week", "create-plan"]) get(id).disabled = false;
      setStatus(feedback, "Semana de " + label + ".", "success");
    } catch (error) {
      if (token !== weekRequest) return;
      const detail = String(error.message).includes("planned_on")
        ? "Atualize supabase/despesas-operacionais.sql para habilitar o planejamento semanal."
        : "Não foi possível carregar a semana. Selecione a data novamente para tentar.";
      setStatus(feedback, detail, "error");
    }
  }

  async function load(message = "") {
    const token = ++request;
    const month = period.value;
    const first = month + "-01";
    const panels = ["month-budget", "view-controls"];
    const actions = ["budget", "create", "create-request"];
    for (const id of panels) get(id).hidden = true;
    monthReady = false;
    historyRequest++;
    applyView();
    get("metrics").replaceChildren();
    for (const id of actions) get(id).disabled = true;
    if (!month || !period.checkValidity()) {
      showNotice("Selecione uma competência válida.");
      return;
    }
    showNotice("Consultando despesas e orçamento no banco de dados…", "busy");
    try {
      const budgetQuery = client.from(budgetTable).select("*").eq("period", first).maybeSingle();
      const [items, result] = await Promise.all([
        readExpenses(query => query.not("entry_type", "is", null).gte("incurred_on", first)
          .lt("incurred_on", shiftMonth(month, 1) + "-01"), "incurred_on", false),
        budgetQuery
      ]);
      if (token !== request) return;
      if (result.error) throw result.error;
      rows = items.map(expenseType);
      budget = result.data;
      monthReady = true;
      renderFilters();
      renderBudget();
      renderView();
      for (const id of actions) get(id).disabled = false;
      for (const id of panels) get(id).hidden = false;
      showNotice(message || (items.length || budget ? "Competência carregada." : "Nenhum lançamento ou orçamento nesta competência."), items.length || budget || message ? "success" : "idle");
      if (view === "history") loadHistory();
    } catch (error) {
      if (token !== request) return;
      const detail = String(error.message).includes("entry_type")
        ? "O módulo precisa da atualização do banco. Aplique supabase/despesas-operacionais.sql."
        : "Não foi possível carregar a competência. Selecione o período novamente para tentar.";
      showNotice((message ? message + " " : "") + detail, "error");
    }
  }

  function populatePicker(select, options, selected) {
    const names = options.filter(name => !selected || groupKey(name) !== groupKey(selected) || name === selected);
    if (selected && !names.includes(selected)) names.push(selected);
    names.sort((a, b) => a.localeCompare(b, "pt-BR"));
    select.replaceChildren(new Option(select.required ? "Selecione" : "Sem fornecedor", ""),
      ...names.map(name => new Option(name, name)));
    select.value = selected ?? "";
  }

  function addCatalogPicker(context, key, title, required, selected) {
    const group = node("div", null, fieldBox);
    group.className = "catalog-picker";
    const select = node("select", null, node("label", title, group));
    select.name = key;
    select.required = required;
    select.disabled = true;
    populatePicker(select, [], selected);
    const add = button(group, optionKinds[key].add, () => {
      context.closeCatalogEntry?.();
      add.hidden = true;
      add.setAttribute("aria-expanded", "true");
      panel.hidden = false;
      save.disabled = true;
      context.closeCatalogEntry = close;
      input.focus();
    });
    add.disabled = true;
    add.setAttribute("aria-expanded", "false");
    add.setAttribute("aria-controls", "catalog-entry-" + key);

    const panel = node("div", null, group);
    panel.id = "catalog-entry-" + key;
    panel.className = "catalog-entry";
    panel.hidden = true;
    const input = node("input", null, node("label", "Nome", panel));
    input.type = "text";
    input.maxLength = optionKinds[key].max;
    const feedback = node("p", null, panel);
    feedback.className = "catalog-feedback";
    feedback.setAttribute("role", "status");
    const actions = node("div", null, panel);
    actions.className = "actions";
    const register = button(actions, "Cadastrar", registerOption);
    const cancel = button(actions, "Cancelar", () => {
      close();
      add.focus();
    });
    input.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      registerOption();
    });

    function close() {
      panel.hidden = true;
      add.hidden = false;
      add.setAttribute("aria-expanded", "false");
      input.value = "";
      feedback.textContent = "";
      context.closeCatalogEntry = null;
      save.disabled = false;
    }

    async function registerOption() {
      if (busy) return;
      const name = input.value.normalize("NFC").trim().replace(/\s+/g, " ");
      if (!name) {
        feedback.textContent = "Informe um nome.";
        input.focus();
        return;
      }
      busy = true;
      input.disabled = register.disabled = cancel.disabled = true;
      for (const picker of context.catalogPickers) picker.add.disabled = true;
      feedback.textContent = "Cadastrando…";
      try {
        const { data, error } = await client.rpc("register_operational_expense_option", { p_kind: key, p_name: name });
        if (error || typeof data !== "string") throw new Error(error?.message);
        const options = context.catalog[key];
        if (!options.includes(data)) options.push(data);
        populatePicker(select, options, data);
        close();
        setStatus(get("catalog-status"), "Item selecionado: " + data + ".", "success");
        select.focus();
      } catch {
        feedback.textContent = "Não foi possível cadastrar. Tente novamente.";
      } finally {
        busy = false;
        input.disabled = register.disabled = cancel.disabled = false;
        for (const picker of context.catalogPickers) picker.add.disabled = false;
      }
    }

    context.catalogPickers.push({ select, add, key, selected });
  }

  async function loadCatalog(context) {
    const feedback = get("catalog-status");
    const retry = get("retry-catalog");
    retry.hidden = true;
    setStatus(feedback, "Carregando opções de cadastro…", "busy");
    try {
      const options = { unit: [], category: [], supplier: [] };
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client.from(optionTable).select("kind,name")
          .order("kind").order("name_key").range(offset, offset + 499);
        if (editing !== context || !editor.open) return;
        if (error) throw error;
        for (const item of data) options[item.kind].push(item.name);
        if (data.length < 500) break;
      }
      context.catalog = options;
      for (const { select, add, key, selected } of context.catalogPickers) {
        populatePicker(select, options[key], selected);
        select.disabled = add.disabled = false;
      }
      save.disabled = false;
      setStatus(feedback, "");
    } catch (error) {
      if (editing !== context || !editor.open) return;
      const migrationNeeded = ["PGRST205", "42P01"].includes(error.code);
      setStatus(feedback, migrationNeeded ? "Aplique a atualização do banco para habilitar os cadastros."
        : "Não foi possível carregar os cadastros.", "error");
      retry.hidden = false;
    }
  }

  function renderBudgetEditor(input) {
    const breakdown = get("budget-breakdown");
    const detail = get("budget-additions-detail");
    const items = rows.filter(addsToBudget);
    detail.hidden = items.length === 0;
    const body = get("budget-additions-rows");
    body.replaceChildren();
    for (const row of items) {
      const tr = node("tr", null, body);
      node("td", date(row.incurred_on), tr);
      node("td", row.description, tr);
      node("td", statuses[row.status], tr);
      node("td", money(cents(row.expected_amount)), tr).className = "num";
    }
    const renderTotals = () => {
      const planned = input.value === "" || !input.validity.valid ? null : cents(input.value);
      const { additions, approved } = monthlyBudget(planned);
      get("budget-additions-amount").textContent = money(additions);
      get("budget-approved-amount").textContent = approved === null ? "Sem orçamento" : money(approved);
    };
    input.addEventListener("input", renderTotals);
    renderTotals();
    breakdown.hidden = false;
  }

  async function loadDecisionAuthor(target, detail, userId) {
    try {
      const { data, error } = await client.from("profiles").select("full_name").eq("id", userId).maybeSingle();
      if (error) throw error;
      target.textContent = detail + " · " + (data?.full_name?.trim() || "Responsável sem nome cadastrado");
    } catch (error) {
      console.error("Falha ao consultar o responsável pela decisão", error);
      target.textContent = detail + " · Responsável indisponível";
    }
  }

  function openEditor(kind, row = null, entryType = "request") {
    if (busy) return;
    const decided = kind === "expense" && row && row.status !== "pendente";
    editing = { kind, row, entryType, month: period.value, catalogPickers: [] };
    get("editor-title").textContent = kind === "budget" ? "Orçamento e plano do mês"
      : kind === "plan" ? (row ? "Editar planejamento" : "Planejar despesa")
      : kind === "execution" ? "Registrar execução da despesa"
      : kind === "cancel" ? "Cancelar despesa autorizada"
      : row ? "Editar lançamento" : entryType === "direct" ? "Registrar despesa realizada" : "Nova solicitação avulsa";
    const hint = get("editor-hint");
    hint.hidden = !decided && !["execution", "cancel"].includes(kind);
    hint.textContent = ["execution", "cancel"].includes(kind)
      ? row.description + " · Previsto " + money(cents(row.expected_amount)) + " para " + date(row.planned_on) + "."
      : row?.status === "autorizada"
      ? "Ao corrigir os dados do lançamento, informe o motivo. A solicitação voltará para autorização."
      : "Ao corrigir os dados do lançamento, informe o motivo para registrar a alteração.";
    fieldBox.replaceChildren();
    get("budget-breakdown").hidden = true;
    get("error").textContent = "";
    setStatus(get("catalog-status"), "");
    get("retry-catalog").hidden = true;
    const fields = {
      budget: [["amount", "Orçamento planejado (R$)", "number", true]],
      plan: planFields,
      execution: executionFields,
      cancel: [["revision_reason", "Motivo do cancelamento", "textarea", true]],
      expense: expenseFields
    }[kind];
    const editorFields = ["plan", "cancel"].includes(kind) ? fields : [...fields, ...actionFields];
    for (const [key, label, type = "text", required = false] of editorFields) {
      if (optionKinds[key]) {
        addCatalogPicker(editing, key, label, required, row?.[key]);
        continue;
      }
      const group = node("label", key === "incurred_on" && row?.source_key ? "Início da competência histórica" : label, fieldBox);
      const input = node(type === "textarea" ? "textarea" : "input", null, group);
      if (type === "textarea") group.className = "wide";
      else input.type = type;
      input.name = key;
      input.required = required;
      if (key === "incurred_on" || key === "planned_on") {
        input.min = key === "planned_on" ? weekBounds(row?.planned_on || weekDate.value).start : "2000-01-01";
        input.max = key === "planned_on" ? weekBounds(row?.planned_on || weekDate.value).end : "2099-12-31";
      }
      if (type === "number") {
        input.step = "0.01";
        input.min = kind === "plan" || (key === "amount" && kind !== "budget") ? "0.01" : "0";
        input.max = "999999999999.99";
      }
      if (row?.type === "weekly" && kind === "expense" && key === "expected_amount") input.readOnly = true;
      if (key === "planned_destination" || key === "planned_owner") input.maxLength = 100;
      if (row?.status === "sem_realizacao" && kind === "expense") {
        if (key === "amount") {
          input.min = "0";
          input.readOnly = true;
          group.title = "Registro histórico sem execução, com valor realizado igual a zero.";
        }
        if (key === "expected_amount") {
          input.min = "0.01";
          input.required = true;
        }
      }
      if (key === "description") input.maxLength = 2000;
      if (key === "revision_reason") input.maxLength = 1000;
      if (type === "checkbox") input.checked = Boolean(row?.[key]);
      else if (kind === "execution" && key === "incurred_on") input.value = localDate;
      else input.value = row?.[key] ?? (key === "planned_on" ? weekDate.value
        : key === "incurred_on" ? (localDate.startsWith(editing.month) ? localDate : editing.month + "-01") : "");
    }
    if (decided) {
      const group = node("label", "Motivo da correção", fieldBox);
      group.className = "wide";
      const reason = node("textarea", null, group);
      reason.name = "revision_reason";
      reason.maxLength = 1000;
    }
    if (row?.decided_at) {
      const decision = row.status === "recusada" ? "Recusa" : "Autorização";
      const when = new Date(row.decided_at).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" });
      const detail = decision + " registrada em " + when;
      const author = node("p", detail + " · " + (row.decided_by ? "Consultando responsável…" : "Responsável sem registro"), fieldBox);
      author.className = "wide";
      if (row.decided_by) loadDecisionAuthor(author, detail, row.decided_by);
    }
    if (kind === "budget") {
      const input = form.elements.namedItem("amount");
      if (!row) input.value = "0";
      renderBudgetEditor(input);
    }
    save.disabled = editing.catalogPickers.length > 0;
    editor.showModal();
    if (save.disabled) loadCatalog(editing);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || save.disabled) return;
    const { kind, row, entryType, month } = editing;
    const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim() || null]));
    if (!["plan", "cancel"].includes(kind)) values.action_done = Boolean(values.action_done);
    if (values.action_plan && (!values.action_owner || !values.action_due)) {
      get("error").textContent = "Informe responsável e prazo para o plano de ação.";
      return;
    }
    if (values.action_done && !values.action_plan) {
      get("error").textContent = "Informe o plano antes de marcar a ação como concluída.";
      return;
    }
    if (kind === "expense") {
      if (!values.incurred_on || !values.unit || !values.category || !values.description) {
        get("error").textContent = "Preencha a data, o centro de custo, a categoria e a descrição.";
        return;
      }
      if (!row && !values.incurred_on.startsWith(month + "-")) {
        get("error").textContent = "Informe uma data da competência selecionada.";
        return;
      }
      if (!row?.source_key && values.expected_amount != null && cents(values.amount) > cents(values.expected_amount) && !values.justification) {
        get("error").textContent = "Justifique o valor acima do previsto.";
        return;
      }
      if (row) {
        const materialChanges = expenseFields.filter(([key, , type]) => {
          const previous = row[key] == null ? null : String(row[key]).trim() || null;
          const current = values[key] ?? null;
          const unchanged = type === "number" && current != null && previous != null
            ? cents(current) === cents(previous)
            : current === previous;
          if (unchanged) delete values[key];
          return !unchanged;
        });
        if (row.status !== "pendente" && materialChanges.length && !values.revision_reason) {
          get("error").textContent = "Informe o motivo da correção.";
          return;
        }
        if (!materialChanges.length) delete values.revision_reason;
      }
    }
    if (kind === "plan" && (!values.planned_on || !values.unit || !values.category || !values.description || !values.planned_owner)) {
      get("error").textContent = "Preencha a data, o centro de custo, a categoria, a descrição e o responsável.";
      return;
    }
    if (kind === "execution" && cents(values.amount) > cents(row.expected_amount) && !values.justification) {
      get("error").textContent = "Justifique o valor realizado acima do previsto.";
      return;
    }
    if (kind === "cancel" && !values.revision_reason) {
      get("error").textContent = "Informe o motivo do cancelamento.";
      return;
    }
    if (kind === "budget" && monthlyBudget(cents(values.amount)).balance < 0 && !values.justification) {
      get("error").textContent = "Justifique o custo realizado acima do orçamento do mês.";
      return;
    }
    busy = true;
    save.disabled = true;
    period.disabled = true;
    get("error").textContent = "";
    setStatus(get("save-status"), "Salvando no banco de dados…", "busy");
    try {
      let query;
      if (kind === "budget" && row) query = client.from(budgetTable).update(values)
        .eq("period", row.period).eq("updated_at", row.updated_at);
      else if (kind === "budget") query = client.from(budgetTable).insert({ ...values, period: month + "-01" });
      else if (kind === "execution") query = client.from(expenseTable).update({ ...values, status: "realizada" })
        .eq("id", row.id).eq("updated_at", row.updated_at);
      else if (kind === "cancel") query = client.from(expenseTable).update({ ...values, status: "cancelada" })
        .eq("id", row.id).eq("updated_at", row.updated_at);
      else if (row) query = client.from(expenseTable).update(values).eq("id", row.id).eq("updated_at", row.updated_at);
      else if (kind === "plan") query = client.from(expenseTable).insert({ ...values, entry_type: "weekly" });
      else query = client.from(expenseTable).insert({ ...values, entry_type: entryType });
      const { data, error } = await query.select().maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("O lançamento foi alterado em outra sessão. Feche o formulário e recarregue a competência.");
      editor.close();
      let message = row?.status === "autorizada" && data.status === "pendente"
        ? "Correção salva. A solicitação voltou para autorização."
        : "Registro salvo com sucesso.";
      if (["expense", "execution"].includes(kind) && data.incurred_on.slice(0, 7) !== period.value) {
        const destination = data.incurred_on.slice(0, 7);
        period.value = destination;
        for (const key of filters) get(key + "-filter").value = "";
        message += " Competência da despesa: " + monthLabel(destination) + ".";
      }
      await Promise.all([load(message), loadWeek()]);
    } catch (error) {
      get("error").textContent = "Não foi possível salvar. " + error.message;
    } finally {
      setStatus(get("save-status"), "");
      save.disabled = false;
      period.disabled = false;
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
        await Promise.all([load("O lançamento mudou em outra sessão. Revise a situação antes de continuar."), loadWeek()]);
        return;
      }
      await Promise.all([load("Situação atualizada."), loadWeek()]);
    } catch (error) {
      showNotice("Não foi possível atualizar a despesa. " + error.message, "error");
    } finally {
      busy = false;
    }
  }

  function reportHeader(title, subtitle, landscape = false) {
    const article = get("documento");
    article.replaceChildren();
    article.classList.toggle("relatorio", landscape);
    const header = node("header", null, article);
    header.className = "report-head";
    const logo = node("img", null, header);
    logo.src = "./assets/a2m-logo-horizontal_azul.svg";
    logo.alt = "A2M Distribuidora";
    node("h1", title, header);
    node("p", subtitle + " · Emitido em " + date(localDate), header);
    return article;
  }

  function reportDetails(article, details) {
    const grid = node("div", null, article);
    grid.className = "report-details";
    for (const [label, value, wide] of details) {
      if (value == null) continue;
      const line = node("p", null, grid);
      if (wide) line.className = "wide";
      node("strong", label, line);
      line.append(document.createTextNode(value));
    }
  }

  function reportTable(article, headings, items) {
    if (!items.length) {
      node("p", "Sem registros no período selecionado.", article);
      return;
    }
    const table = node("table", null, article);
    const header = node("tr", null, node("thead", null, table));
    for (const label of headings) node("th", label, header).scope = "col";
    const body = node("tbody", null, table);
    for (const values of items) {
      const tr = node("tr", null, body);
      for (const value of values) node("td", value ?? "—", tr);
    }
  }

  async function printDocument(article) {
    if (busy) return;
    busy = true;
    const originalTitle = document.title;
    try {
      await article.querySelector("img").decode().catch(() => {});
      document.title = article.querySelector("h1").textContent;
      document.body.classList.add("imprimir");
      window.print();
    } finally {
      document.body.classList.remove("imprimir");
      document.title = originalTitle;
      busy = false;
    }
  }

  function printMonthly() {
    if (busy || !monthReady) return;
    const article = reportHeader("Relatório de despesas operacionais", "Competência " + monthLabel(period.value), true);
    node("h2", "Orçamento da competência", article);
    const { planned, additions } = monthlyBudget();
    reportDetails(article, [
      ["Orçamento planejado", planned === null ? "Sem valor cadastrado" : money(planned)],
      ["Acréscimos dos lançamentos", money(additions)],
      ...budgetCards()
    ]);
    if (budget?.justification) node("p", "Justificativa do mês · " + budget.justification, article);
    if (budget?.action_plan) node("p", "Plano de ação · " + budget.action_plan + " · " + budget.action_owner
      + " · " + date(budget.action_due) + (budget.action_done ? " · Concluído" : ""), article);
    const activeFilters = filters.map(key => get(key + "-filter").selectedOptions[0])
      .filter(option => option?.value).map(option => option.textContent);
    node("h2", "Consolidado por centro de custo e categoria", article);
    node("p", activeFilters.length ? "Filtros aplicados · " + activeFilters.join(" · ") : "Todos os lançamentos da competência.", article);
    reportTable(article, ["Centro de custo", "Categoria", "A validar", "Pendente", "Autorizado", "Realizado"],
      groupedExpenses(visibleRows).map(group => [group.unit, group.category,
        ...["planejada", ...summaryStatuses].map(status => money(totalByStatus(group.rows, status)))]));
    node("h2", "Detalhamento dos lançamentos", article);
    reportTable(article, ["Data", "Despesa", "Centro / categoria", "Tipo", "Valor", "Situação", "Justificativa / ação"],
      visibleRows.map(row => [
        row.source_key ? monthLabel(row.incurred_on.slice(0, 7)) : date(row.incurred_on), row.description,
        row.unit + " / " + row.category, types[row.type], money(cents(row.amount)), statuses[row.status],
        [row.justification, row.action_plan && [row.action_plan, row.action_owner, date(row.action_due),
          row.action_done ? "Concluído" : "Em aberto"].filter(Boolean).join(" · ")].filter(Boolean).join(" / ") || "—"
      ]));
    return printDocument(article);
  }

  function printWeek() {
    if (busy || !week || get("week-content").hidden) return;
    const article = reportHeader("Planejamento semanal de despesas", date(week.start) + " a " + date(week.end), true);
    reportDetails(article, weeklyCards());
    node("h2", "Programação e movimentações", article);
    reportTable(article, ["Data prevista", "Despesa", "Centro / categoria", "Destino", "Responsável",
      "Previsto", "Realizado / data", "Situação"], weekRows.map(weeklyValues));
    return printDocument(article);
  }

  function printRequest(row) {
    if (busy) return;
    const article = reportHeader("Solicitação de autorização de despesa", "Protocolo " + row.id);
    const details = [
      ["Data da despesa", date(row.incurred_on)],
      ["Centro de custo", row.unit], ["Categoria", row.category],
      ["Fornecedor", row.supplier], ["Referência do comprovante", row.reference],
      ["Valor solicitado", money(cents(row.amount))],
      ["Valor previsto", row.expected_amount == null ? null : money(cents(row.expected_amount))],
      ["Desvio", row.expected_amount == null ? null : money(cents(row.amount) - cents(row.expected_amount))],
      ["Descrição", row.description, true], ["Justificativa", row.justification, true], ["Plano de ação", row.action_plan, true],
      ["Responsável pela ação", row.action_owner], ["Prazo da ação", row.action_due ? date(row.action_due) : null]
    ];
    reportDetails(article, details);
    node("h2", "Decisão da gestão", article);
    node("p", "☐ Autorizada     ☐ Recusada", article);
    node("p", "Responsável _______________________________________  Data ____/____/______", article);
    node("p", "Assinatura ____________________________________________________________", article);
    return printDocument(article);
  }

  async function start() {
    const session = await window.A2M_AUTH_READY;
    if (!session || !client) return;
    const admin = await canPublish(client, session);
    if (!admin) return showNotice("Este módulo está disponível para administradores do a2mLOG.", "idle");
    period.value = currentMonth;
    weekDate.value = localDate;
    get("workspace").hidden = false;
    period.addEventListener("change", () => {
      load();
      if (period.value && period.checkValidity()) {
        weekDate.value = period.value === currentMonth ? localDate : period.value + "-01";
        loadWeek();
      }
    });
    weekDate.addEventListener("change", loadWeek);
    for (const key of filters) get(key + "-filter").addEventListener("change", renderView);
    get("clear-filters").addEventListener("click", () => {
      for (const key of filters) get(key + "-filter").value = "";
      renderView();
    });
    get("create").addEventListener("click", () => openEditor("expense", null, "direct"));
    get("create-request").addEventListener("click", () => openEditor("expense"));
    get("create-plan").addEventListener("click", () => openEditor("plan"));
    for (const mode of ["table", "dashboard", "history"]) get("view-" + mode).addEventListener("click", () => {
      if (view === mode) return;
      view = mode;
      applyView();
      if (view === "history") loadHistory();
    });
    get("history-size").addEventListener("change", loadHistory);
    get("history-retry").addEventListener("click", loadHistory);
    get("export-report").addEventListener("click", printMonthly);
    get("export-week").addEventListener("click", printWeek);
    get("budget").addEventListener("click", () => openEditor("budget", budget));
    get("retry-catalog").addEventListener("click", () => loadCatalog(editing));
    get("close").addEventListener("click", () => { if (!busy) editor.close(); });
    editor.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
    form.addEventListener("submit", submit);
    await Promise.all([load(), loadWeek()]);
  }

  start().catch(error => {
    console.error("Falha ao verificar o acesso a Despesas", error);
    showNotice("Não foi possível validar seu acesso. Atualize a página para tentar novamente.", "error");
  });
})();
