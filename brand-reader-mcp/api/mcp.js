// Minimal MCP server (Streamable HTTP, stateless JSON responses) exposing one tool: read_brand.
import { readBrand } from "../lib/reader.js";

const TOOL = {
  name: "read_brand",
  description: "Read a company's brand from its public website: theme color, brand CSS variables, header and button colors, logo (data URI), and a suggested navigation/buttons color pair.",
  inputSchema: { type: "object", properties: { url: { type: "string", description: "Website or domain, e.g. example.com" } }, required: ["url"] },
  annotations: { readOnlyHint: true, openWorldHint: true },
};
const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

async function handle(msg) {
  const { id, method, params } = msg || {};
  if (method === "initialize") return ok(id, { protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "brand-reader", version: "1.0.0" } });
  if (method === "ping") return ok(id, {});
  if (method === "tools/list") return ok(id, { tools: [TOOL] });
  if (method === "tools/call") {
    if (params?.name !== "read_brand") return fail(id, -32602, "unknown tool");
    const url = String(params?.arguments?.url || "").trim();
    if (!url) return ok(id, { isError: true, content: [{ type: "text", text: "url is required" }] });
    try {
      const brand = await readBrand(url);
      return ok(id, { content: [{ type: "text", text: JSON.stringify(brand) }], structuredContent: brand });
    } catch (e) {
      return ok(id, { isError: true, content: [{ type: "text", text: `Could not read ${url}: ${e.message}` }] });
    }
  }
  if (id === undefined || id === null) return null;          // notifications (e.g. notifications/initialized)
  return fail(id, -32601, "method not found");
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type, mcp-session-id, mcp-protocol-version, authorization");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS, DELETE");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method === "GET") return res.status(405).setHeader("Allow", "POST").end();
  if (req.method === "DELETE") return res.status(200).end();
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { return res.status(400).json(fail(null, -32700, "parse error")); } }
  if (body == null) { const chunks = []; for await (const c of req) chunks.push(c); try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return res.status(400).json(fail(null, -32700, "parse error")); } }
  const out = Array.isArray(body) ? (await Promise.all(body.map(handle))).filter(Boolean) : await handle(body);
  if (!out || (Array.isArray(out) && !out.length)) return res.status(202).end();
  res.status(200).setHeader("Content-Type", "application/json").send(JSON.stringify(out));
}
export const config = { maxDuration: 30 };
