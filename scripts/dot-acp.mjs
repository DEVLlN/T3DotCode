// T3's local ACP driver owns model switching, handoffs, and thread history.
import { setTimeout as delay } from "node:timers/promises";
import { createInterface } from "node:readline";
import { request } from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function desktop(body, signal) {
  const socketPath = readFileSync(join(import.meta.dirname, "..", "dot-socket"), "utf8");
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, method: "POST", signal }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        text += chunk;
      });
      res.on("error", reject);
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(Error("Desktop unavailable"));
        try {
          resolve(JSON.parse(text));
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

const sessions = new Map();
const send = (message) =>
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
const modelId = (dot) =>
  "dot-" +
  createHash("sha256")
    .update(JSON.stringify([dot.path, dot.name]))
    .digest("hex")
    .slice(0, 24);
const options = (session) => [
  {
    type: "select",
    category: "model",
    id: "model",
    name: "Dot",
    currentValue: session.model,
    options: session.dots.map((dot) => ({ value: modelId(dot), name: dot.name })),
  },
];

function promptText(blocks) {
  if (!blocks?.length || blocks.some((b) => b.type !== "text")) return null;
  // T3 appends runtime notes for CLI agents. Preserve its provider handoff
  // and current request, without forwarding CLI-only tool instructions.
  const texts = blocks.map((b) => b.text);
  if (texts.length > 1 && texts.at(-1).startsWith("<runtime_info>")) texts.pop();
  const last = texts.at(-1);
  // Current ACP puts the request first. Only unwrap a complete T3 envelope.
  const current = last.match(
    /^<user_request>\n([\s\S]*)\n<\/user_request>\n\n<t3_code_instructions>\n([\s\S]*)\n\n\[T3 Code ([a-f0-9]{16})\]\n<\/t3_code_instructions>$/,
  );
  if (current && createHash("sha256").update(current[2]).digest("hex").slice(0, 16) === current[3])
    texts[texts.length - 1] = current[1];
  const wrapped = last.match(
    /^<t3_code_instructions>[\s\S]*?<\/t3_code_instructions>\s*<user_request>\n([\s\S]*)\n<\/user_request>$/,
  );
  if (wrapped) texts[texts.length - 1] = wrapped[1];
  const text = texts.join("\n\n");
  const marker = "\n\nUser message:\n";
  const boundary = text.startsWith("Context handoff (") ? text.lastIndexOf(marker) : -1;
  if (boundary < 0) return text.length <= 15500 ? { text } : null;
  const request = text.slice(boundary + marker.length);
  if (!request.trim() || request.length > 15500) return null;
  // Keep the latest history inside the relay's JSON limit, even with escaped text.
  let context = text.slice(0, boundary);
  if (JSON.stringify({ text: request, context }).length > 250000)
    context = "Earlier context omitted.\n\n" + context.slice(-25000).toWellFormed();
  return { text: request, context };
}

async function handle(method, params) {
  if (method === "initialize")
    return {
      protocolVersion: 1,
      agentCapabilities: {},
      authMethods: [],
      agentInfo: { name: "T3DotCode", version: "1" },
    };
  const { sessionId } = params;
  if (method === "session/new") {
    const { dots } = await desktop({ op: "list" }, AbortSignal.timeout(12000));
    if (!dots?.length) throw Error("No Dots");
    const session = { dots, model: modelId(dots[0]) };
    const id = randomUUID();
    sessions.set(id, session);
    return { sessionId: id, configOptions: options(session) };
  }
  const session = sessions.get(sessionId);
  if (!session) throw Error("Unknown session");
  if (method === "session/cancel" || method === "session/close") {
    session.controller?.abort();
    if (method === "session/close") sessions.delete(sessionId);
    return {};
  }
  if (method === "session/set_config_option" || method === "session/set_model") {
    const value = method === "session/set_model" ? params.modelId : params.value;
    if (
      session.controller ||
      (params.configId && params.configId !== "model") ||
      !session.dots.some((dot) => modelId(dot) === value)
    )
      throw Error("Unknown Dot");
    session.model = value;
    return { configOptions: options(session) };
  }
  if (method !== "session/prompt") return undefined;
  if (session.controller) throw Error("Busy");
  const prompt = promptText(params.prompt);
  if (!prompt) throw Error("Unsupported prompt");
  const dot = session.dots.find((d) => modelId(d) === session.model);
  const controller = new AbortController();
  session.controller = controller;
  try {
    // Let a cancel already queued on stdin win before handing off to the webview.
    await delay(50, undefined, { signal: controller.signal });
    const result = await desktop(
      { op: "prompt", dot, ...prompt },
      AbortSignal.any([controller.signal, AbortSignal.timeout(200000)]),
    );
    if (controller.signal.aborted) return { stopReason: "cancelled" };
    if (!result.text) throw Error("No reply");
    send({
      method: "session/update",
      params: {
        sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: result.text },
        },
      },
    });
    return { stopReason: "end_turn" };
  } catch (error) {
    if (controller.signal.aborted) return { stopReason: "cancelled" };
    throw error;
  } finally {
    delete session.controller;
  }
}

const lines = createInterface({ input: process.stdin });
lines.on("close", () => {
  for (const s of sessions.values()) s.controller?.abort();
});
lines.on("line", async (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params = {} } = message;
  if (!method) return;
  try {
    const result = await handle(method, params);
    if (id !== undefined)
      send(
        result === undefined
          ? { id, error: { code: -32601, message: "Unsupported method" } }
          : { id, result },
      );
  } catch (error) {
    if (id !== undefined)
      send({
        id,
        error: {
          code: -32000,
          message:
            error.message === "Unsupported prompt"
              ? "Dots accept text up to 15,500 characters."
              : method === "session/prompt"
                ? "Dot delivery could not be confirmed. Check the full Dot chat before retrying."
                : "Open T3DotCode and check the selected Dot and local helper.",
        },
      });
  }
});
