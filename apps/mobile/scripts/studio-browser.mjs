export async function studioBrowser() {
  const endpoint = process.env.STUDIO_CDP ?? "http://127.0.0.1:9336";
  const page = await fetch(endpoint + "/json/new?about:blank", { method: "PUT" }).then(r => r.json());
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const key = ++id;
      function reply({ data }) {
        const message = JSON.parse(data);
        if (message.id !== key) return;
        socket.removeEventListener("message", reply);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
      socket.addEventListener("message", reply);
      socket.send(JSON.stringify({ id: key, method, params }));
    });
  }
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  await send("Page.enable");
  async function navigate(url) {
    await send("Page.navigate", { url });
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === "complete"`).catch(() => false)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(`Browser did not load ${url}`);
  }
  return { send, evaluate, navigate, close: async () => {
    socket.close();
    await fetch(endpoint + "/json/close/" + page.id);
  } };
}
