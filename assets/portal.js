(() => {
  const cards = [...document.querySelectorAll("#moduleList .module")];
  const search = document.querySelector("#moduleSearch");
  const count = document.querySelector("#moduleCount");
  const empty = document.querySelector("#modulesEmpty");
  const title = document.querySelector("#welcomeTitle");
  const message = document.querySelector("#welcomeMessage");
  const date = document.querySelector("#welcomeDate");

  const normalize = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR");

  const updateCards = () => {
    const query = normalize(search?.value.trim());
    let visible = 0;

    for (const card of cards) {
      const matches = !query || normalize(card.textContent).includes(query);
      card.hidden = !matches;
      if (matches) visible += 1;
    }

    if (count) {
      count.textContent = query
        ? `${visible} ${visible === 1 ? "painel encontrado" : "painéis encontrados"}`
        : `${visible} ${visible === 1 ? "painel disponível" : "painéis disponíveis"}`;
    }
    if (empty) empty.hidden = visible > 0;
  };

  search?.addEventListener("input", updateCards);

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

    if (event.key === "/" && !isTyping) {
      event.preventDefault();
      search?.focus();
    }
    if (event.key === "Escape" && target === search && search.value) {
      search.value = "";
      updateCards();
    }
  });

  const setGreeting = async () => {
    if (date) {
      date.textContent = new Intl.DateTimeFormat("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date());
      date.dateTime = new Date().toISOString();
    }

    try {
      const session = await window.A2M_AUTH_READY;
      const user = session?.user;
      if (!user) return;

      const metadata = user.user_metadata || {};
      const providedName = metadata.full_name || metadata.name || metadata.display_name;
      const sourceName = providedName || user.email?.split("@")[0] || "";
      const firstName = String(sourceName).trim().split(/[\s._-]+/).filter(Boolean)[0];
      const greeting =
        new Date().getHours() < 12
          ? "Bom dia"
          : new Date().getHours() < 18
            ? "Boa tarde"
            : "Boa noite";

      if (title) {
        title.textContent = firstName
          ? `${greeting}, ${firstName.charAt(0).toLocaleUpperCase("pt-BR")}${firstName.slice(1)}!`
          : `${greeting}!`;
      }
      if (message) {
        message.textContent = "Que bom ter você por aqui. Encontre um painel e acompanhe a operação de hoje.";
      }
    } catch {
      if (message) message.textContent = "Seus painéis logísticos estão reunidos em um só lugar.";
    }
  };

  updateCards();
  setGreeting();
})();
