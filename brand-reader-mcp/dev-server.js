// Local test server: node dev-server.js  ->  http://localhost:3333/mcp
import http from "node:http"; import handler from "./api/mcp.js";
http.createServer((req, res) => {
  res.status = c => { res.statusCode = c; return res; };
  res.json = o => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
  res.send = s => res.end(s);
  handler(req, res).catch(e => { res.statusCode = 500; res.end(String(e)); });
}).listen(process.env.PORT || 3333, () => console.log("Brand Reader MCP on http://localhost:" + (process.env.PORT || 3333) + "/mcp"));
