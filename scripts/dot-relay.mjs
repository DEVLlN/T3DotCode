// Private ACP socket on one side, one verified T3 desktop stream on the other.
// Never replay a command if either end disconnects after sending.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { writeFileSync, mkdtempSync, rmdirSync } from "node:fs";
import { join } from "node:path";

async function json(req) {
  let data = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 256000) throw Error("Oversized Dot request");
  }
  return JSON.parse(data);
}

export function dotRelay(folder) {
  // Unix socket names have a short byte limit, including the home directory.
  const mac = process.platform !== "win32";
  const temporary = mac && Buffer.byteLength(folder) > 84 ? mkdtempSync("/tmp/t3dot-") : null;
  const socket = mac
    ? join(temporary ?? folder, randomUUID().slice(0, 12))
    : "\\\\.\\pipe\\t3dot-" + randomUUID();
  let stream;
  const pending = new Map();
  const agent = createServer(async (req, res) => {
    if (!stream || pending.size >= 12) return res.writeHead(503).end();
    const id = randomUUID();
    try {
      const body = await json(req);
      if (!stream || pending.size >= 12 || res.destroyed) return res.writeHead(503).end();
      const timer = setTimeout(() => res.writeHead(504).end(), 195000);
      pending.set(id, res);
      res.on("close", () => {
        clearTimeout(timer);
        if (pending.delete(id)) stream?.write(JSON.stringify({ cancel: id }) + "\n");
      });
      stream.write(JSON.stringify({ ...body, id }) + "\n");
    } catch {
      res.writeHead(400).end();
    }
  });
  agent.on("error", () => stream?.destroy());
  agent.listen(socket, () => {
    try {
      writeFileSync(join(folder, "dot-socket"), socket, { mode: 0o600 });
    } catch {
      agent.close();
      stream?.destroy();
    }
  });
  return {
    async desktop(req, res, nonce) {
      if (req.method === "GET") {
        if (stream) return res.writeHead(409).end();
        stream = res;
        res.writeHead(200, { "Content-Type": "application/x-ndjson" });
        res.write(JSON.stringify({ nonce }) + "\n");
        const keepalive = setInterval(() => res.write("\n"), 25000);
        res.on("close", () => {
          clearInterval(keepalive);
          stream = undefined;
          for (const reply of pending.values()) reply.writeHead(503).end();
          pending.clear();
        });
        return;
      }
      try {
        const { id, result } = await json(req);
        const reply = pending.get(id);
        if (!reply) return res.writeHead(404).end();
        pending.delete(id);
        reply.end(JSON.stringify(result));
        res.writeHead(204).end();
      } catch {
        res.writeHead(400).end();
      }
    },
    close() {
      stream?.end();
      agent.close(() => {
        if (temporary) rmdirSync(temporary);
      });
    },
  };
}
