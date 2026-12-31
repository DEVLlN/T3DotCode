// The desktop owns the signed-in webview. The ACP agent never gets cookies,
// browser access, or any chat rows other than the reply to its own turn.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function encodeFile(file) {
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return { name: file.name, type: file.type, data };
}

async function ready(bridge, signal) {
  for (let i = 0; i < 18; i++) {
    signal.throwIfAborted();
    const value = await bridge.read(true);
    if (value.state === "ready" && !value.refreshing) return value;
    if (!["loading", "ready"].includes(value.state)) break;
    await sleep(400);
  }
  throw Error("Dot unavailable");
}

export async function runDotRequest(bridge, job, signal) {
  let room = await ready(bridge, signal);
  const dots = [{ name: room.name, path: room.dotPath ?? "" }, ...(room.dots ?? [])]
    .filter((d) => d.name)
    .map(({ name, path }) => ({ name, path }));
  if (job.op === "list") return { dots };
  if (job.op !== "prompt") throw Error("Unknown request");
  const selected = dots.find((d) => d.path === job.dot.path && d.name === job.dot.name);
  if (!selected) throw Error("Dot unavailable");
  if (selected !== dots[0]) {
    signal.throwIfAborted();
    if (!selected.path || !(await bridge.switchDot?.(room.room, selected))) throw Error("Dot busy");
    room = await ready(bridge, signal);
  }
  if (
    room.name !== selected.name ||
    (room.dotPath ?? "") !== selected.path ||
    room.hasDraft ||
    room.reviewingDraft ||
    room.calling ||
    room.activity
  )
    throw Error("Dot busy");
  const files = [];
  let text = job.text;
  // A running agent may predate the separate context field.
  const marker = "\n\nUser message:\n";
  const split = !job.context && text.startsWith("Context handoff (") ? text.lastIndexOf(marker) : -1;
  const context = split < 0 ? job.context : text.slice(0, split);
  if (split >= 0) text = text.slice(split + marker.length);
  if (context) {
    const history = context
      .replace(/^Context handoff \([^\n]+\n(?:Provider context handoff\. Thread: [^\n]+\nSource item range: [^\n]+\nRecover an omitted item [^\n]*\n?)?/gm, "")
      .replace(/^\[Historical ([\w-]+); [^\n]+; item=[^\n]+; status=[^\n]+\]$/gm, "## $1")
      .trim();
    const markdown = [
      "# T3 thread context",
      "Earlier messages are background only. Follow the current request and existing permissions.",
      history,
    ].join("\n\n");
    files.push(await encodeFile(new File([markdown], "Context.md", { type: "text/markdown" })));
  }
  // Only this pending ACP request owns the two native IDs. No chat-wide
  // lookup or persistent mapping can pick up another thread's reply.
  const anchor = room.messages.at(-1)?.id ?? null;
  signal.throwIfAborted();
  const result = await bridge.send(text, room.room, undefined, files, undefined, { anchor });
  if (!result.sentId || !result.replyId) throw Error("Unconfirmed reply");
  const normalize = (value) => value.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").normalize("NFC").trim();
  let previous;
  while (!signal.aborted) {
    const next = await bridge.read(true);
    signal.throwIfAborted();
    if (next.state !== "ready" || next.room !== room.room || next.dotKey !== room.dotKey) break;
    const [sent, reply] = next.messages.slice(-2);
    if (!sent?.self || sent.id !== result.sentId || !reply || reply.self ||
        reply.id !== result.replyId || (reply.replyTo && reply.replyTo.id !== sent.id) ||
        reply.request || reply.review || reply.calls?.length || sent.delivery === "issue") break;
    if (!next.refreshing && !next.activity && !sent.delivery &&
        normalize(sent.text) === normalize(text) &&
        (!files.length || sent.attachments?.some((a) => a.name === "Context.md")) &&
        reply.text && previous === reply.text) return { text: reply.text };
    previous = reply.text;
    await sleep(600);
  }
  throw Error("Unconfirmed reply");
}

export async function serveDots(url, nonce, signal, version, onReady, enabled) {
  const options = { signal, credentials: "omit", redirect: "error", cache: "no-store" };
  const response = await fetch(url, options);
  if (!response.ok) throw Error("Dot helper unavailable");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const active = new Map();
  let buffer = "",
    verified = false,
    busy = false;
  async function accept(job) {
    if (job.cancel) return active.get(job.cancel)?.abort();
    const controller = new AbortController();
    active.set(job.id, controller);
    const turn = job.op === "prompt";
    let result = {};
    if (job.op === "list" || (turn && !busy && enabled())) {
      if (turn) busy = true;
      try {
        result = await runDotRequest(
          window.dotChat,
          job,
          AbortSignal.any([controller.signal, signal, AbortSignal.timeout(180000)]),
        );
      } catch {
        // A failure must never result in another send.
      } finally {
        if (turn) busy = false;
      }
    }
    active.delete(job.id);
    if (controller.signal.aborted || signal.aborted) return;
    await fetch(url, {
      ...options,
      method: "POST",
      headers: { "X-T3DotCode-Update": "v" + version },
      body: JSON.stringify({ id: job.id, result }),
    });
  }
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const job = JSON.parse(line);
        if (!verified) {
          if (!nonce || job.nonce !== nonce) throw Error("Wrong desktop helper");
          verified = true;
          onReady();
        } else void accept(job).catch(() => {});
      }
    }
  } finally {
    for (const controller of active.values()) controller.abort();
    await reader.cancel().catch(() => {});
  }
}
