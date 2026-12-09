// 只用 Node 內建模組的靜態檔案伺服器（不用 npm install）。
//   node ui/serve.js        → http://localhost:5173
// 需要透過伺服器開啟：直接雙擊 index.html 時，瀏覽器不會載入 JS 模組，也不能定位。
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)));
const port = Number(process.env.PORT) || 5173;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    const file = resolve(join(root, path === "/" ? "index.html" : path));
    const type = TYPES[extname(file)];
    if (!file.startsWith(root + sep) || !type) throw new Error("not found");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" }).end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("404");
  }
}).listen(port, "127.0.0.1", () => console.log(`UI：http://localhost:${port}`));
