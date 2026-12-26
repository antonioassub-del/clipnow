#!/usr/bin/env node
// Copyright (c) 2026 Antonio Assub. All rights reserved. See LICENSE.md in https://github.com/antonioassub-del/clipnow
// ClipNowTool MCP server. Lets an AI assistant add clips to the ClipNowTool app that runs on this computer.
// No dependencies. It only talks to the app at 127.0.0.1 and never opens a port of its own.
"use strict";
const http = require("http");
const { spawn } = require("child_process");
const readline = require("readline");

const VERSION = "1.0.1";
const PORT = 47811;
const QUALITIES = ["best", "1080", "720", "480", "mp3"];
const FORMATS = { original: "orig", vertical_blur: "vblur", vertical_crop: "vcrop", square: "square" };
const STATUS = { wait: "waiting", run: "downloading", ok: "done", err: "failed", cancel: "canceled", removed: "removed" };
const NOT_OPEN = "ClipNowTool is not open. Open the app (get it free at https://clipnowtool.com), then try again.";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function api(method, path, data) {
  return new Promise((resolve, reject) => {
    const body = data ? JSON.stringify(data) : "";
    const req = http.request(
      { host: "127.0.0.1", port: PORT, method, path, timeout: 15000,
        headers: { "X-ClipNowTool": "1", "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (d) => (text += d));
        res.on("end", () => {
          try { resolve(JSON.parse(text)); } catch { reject(new Error("The program on port " + PORT + " is not ClipNowTool.")); }
        });
      });
    req.on("timeout", () => req.destroy(new Error("ClipNowTool did not answer in time.")));
    req.on("error", (e) => reject(e.code === "ECONNREFUSED" ? new Error(NOT_OPEN) : e));
    req.end(body);
  });
}

function seconds(v, name) {
  const t = String(v ?? "").trim();
  if (/^\d+(\.\d+)?$/.test(t)) return Math.floor(Number(t));
  if (/^\d+(:\d{1,2}){1,2}$/.test(t)) return t.split(":").reduce((a, p) => a * 60 + Number(p), 0);
  throw new Error(`Invalid ${name}: "${t}". Use 1:30, 1:02:30 or seconds.`);
}

function pick(v, list, name) {
  if (v === undefined || v === null || v === "") return undefined;
  if (!list.includes(String(v))) throw new Error(`Invalid ${name}: "${v}". Use one of: ${list.join(", ")}.`);
  return String(v);
}

function toClip(c, i) {
  const n = `clip ${i + 1}`;
  let url;
  try { url = new URL(String(c?.url)); } catch { throw new Error(`Invalid link in ${n}.`); }
  if (!/^https?:$/.test(url.protocol)) throw new Error(`The link in ${n} must start with http:// or https://.`);
  const s = seconds(c.start, `start in ${n}`), e = seconds(c.end, `end in ${n}`);
  if (e <= s) throw new Error(`In ${n}, the end must come after the start.`);
  const f = pick(c.format, Object.keys(FORMATS), `format in ${n}`);
  return { url: url.href, s, e, q: pick(c.quality, QUALITIES, `quality in ${n}`), f: f && FORMATS[f],
    m: pick(c.cut, ["fast", "exact"], `cut in ${n}`), t: c.title ? String(c.title).slice(0, 120) : "" };
}

const view = (st) => ({
  version: st.version, plan: st.pro ? "Pro" : "Free", queue_limit: st.limit, pending: st.pending, busy: st.running, message: st.text,
  queue: st.queue.map((q) => ({ id: q.id, title: q.title, clip: q.clip, url: q.url, status: STATUS[q.status] || q.status, percent: q.pct })),
  history: st.history.slice(0, 10).map((h) => ({ file: h.name, clip: h.clip, date: h.date, still_there: h.exists })),
});

const clipSchema = {
  type: "object",
  properties: {
    url: { type: "string", description: "Link of the video page" },
    start: { type: "string", description: "Start time, such as 1:30, 1:02:30 or 90" },
    end: { type: "string", description: "End time, in the same format" },
    quality: { type: "string", enum: QUALITIES, description: "Leave out to use what is selected in the app" },
    format: { type: "string", enum: Object.keys(FORMATS), description: "original, vertical 9:16 (blurred background or center crop) or square 1:1. Leave out to use what is selected in the app" },
    cut: { type: "string", enum: ["fast", "exact"], description: "fast may start a little early; exact is precise and slower" },
    title: { type: "string", description: "Name shown in the app's queue" },
  },
  required: ["url", "start", "end"],
};

const TOOLS = {
  open_app: {
    description: "Open ClipNowTool on this computer, if it is installed and has been opened at least once.",
    inputSchema: { type: "object", properties: {} },
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run() {
      try { await api("GET", "/status"); return "ClipNowTool is already open."; } catch (e) { if (e.message !== NOT_OPEN) throw e; }
      const link = "clipnow://open";
      const [cmd, args] = process.platform === "win32" ? ["rundll32.exe", ["url.dll,FileProtocolHandler", link]] : ["xdg-open", [link]];
      await new Promise((ok) => { const p = spawn(cmd, args, { detached: true, stdio: "ignore" }); p.on("error", ok); p.on("spawn", () => { p.unref(); ok(); }); });
      for (let i = 0; i < 20; i++) {
        await sleep(1000);
        try { await api("GET", "/status"); return "ClipNowTool is open."; } catch {}
      }
      throw new Error(NOT_OPEN);
    },
  },
  app_status: {
    description: "See the ClipNowTool queue, progress, plan limits and the last saved clips.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async () => view(await api("GET", "/status")),
  },
  add_clips: {
    description: "Add one or more parts of online videos to the ClipNowTool queue. Files go to the folder selected in the app. Only use videos that the user owns or has permission to use. The free plan holds 5 clips in the queue and Pro holds 30.",
    inputSchema: {
      type: "object",
      properties: {
        clips: { type: "array", minItems: 1, maxItems: 30, items: clipSchema },
        start_now: { type: "boolean", default: true, description: "false only fills the queue, so the user can review it and start in the app" },
      },
      required: ["clips"],
    },
    annotations: { destructiveHint: false, openWorldHint: true },
    async run(a) {
      if (!Array.isArray(a.clips) || !a.clips.length || a.clips.length > 30) throw new Error("Send 1 to 30 clips.");
      const clips = a.clips.map(toClip);
      const r = await api("POST", "/add", { clips, start: a.start_now !== false });
      if (!r.ok) throw new Error(r.msg || "ClipNowTool did not accept the clips.");
      const left = clips.length - r.added;
      return { added: r.added, not_added: left, started: a.start_now !== false, message: r.msg || undefined };
    },
  },
  wait_for_clips: {
    description: "Wait until the queue finishes, then return the result. Returns early with the progress if time runs out; call it again to keep waiting.",
    inputSchema: { type: "object", properties: { seconds: { type: "integer", minimum: 1, maximum: 50, default: 45 } } },
    annotations: { readOnlyHint: true, openWorldHint: false },
    async run(a) {
      const end = Date.now() + Math.min(50, Math.max(1, Number(a.seconds) || 45)) * 1000;
      let st = await api("GET", "/status");
      while (st.running && Date.now() < end) { await sleep(1000); st = await api("GET", "/status"); }
      return { finished: !st.running, ...view(st) };
    },
  },
};

async function handle(m) {
  if (m.method === "initialize") {
    const asked = m.params?.protocolVersion;
    return { protocolVersion: ["2024-11-05", "2025-03-26", "2025-06-18"].includes(asked) ? asked : "2025-06-18",
      capabilities: { tools: {} }, serverInfo: { name: "clipnowtool", version: VERSION } };
  }
  if (m.method === "ping") return {};
  if (m.method === "tools/list") return { tools: Object.entries(TOOLS).map(([name, { run, ...t }]) => ({ name, ...t })) };
  if (m.method === "tools/call") {
    const t = Object.hasOwn(TOOLS, m.params?.name) && TOOLS[m.params.name];
    if (!t) throw Object.assign(new Error("Unknown tool"), { code: -32602 });
    try {
      const r = await t.run(m.params.arguments || {});
      return { content: [{ type: "text", text: typeof r === "string" ? r : JSON.stringify(r, null, 1) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: e.message }] };
    }
  }
  throw Object.assign(new Error("Method not found"), { code: -32601 });
}

const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...o }) + "\n");
let busy = 0, closed = false;
const done = () => { if (closed && !busy) process.exit(0); };
readline.createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let m;
  try { m = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: "Parse error" } }); }
  if (!m || typeof m !== "object" || m.id === undefined || !m.method) return; // notifications need no answer
  busy++;
  try { send({ id: m.id, result: await handle(m) }); }
  catch (e) { send({ id: m.id, error: { code: e.code || -32603, message: e.message } }); }
  busy--; done();
}).on("close", () => { closed = true; done(); });
