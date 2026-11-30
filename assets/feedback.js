(() => {
  function setStatus(element, message, state = "idle") {
    element.dataset.feedback = state;
    element.textContent = message;
  }

  async function canPublish(client, session) {
    const { data, error } = await client.from("profiles")
      .select("role").eq("id", session.user.id).maybeSingle();
    if (error) throw error;
    return data?.role === "admin";
  }

  function bindUpload(input, status, publish, errorMessage = error => error.message) {
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file || input.disabled) return;

      input.disabled = true;
      const progress = message => setStatus(status, message, "busy");
      try {
        progress(`Lendo o arquivo ${file.name}…`);
        const accepted = input.accept.split(",").some(ext =>
          file.name.toLowerCase().endsWith(ext.trim()));
        if (!accepted) throw new Error("Selecione um arquivo em um dos formatos indicados.");
        const message = await publish(file, progress);
        setStatus(status, message, "success");
      } catch (error) {
        setStatus(status, errorMessage(error), "error");
      } finally {
        input.value = "";
        input.disabled = false;
      }
    });
  }

  window.A2M_FEEDBACK = { setStatus, canPublish, bindUpload };
})();
