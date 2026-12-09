// 收集 demo 用的快取：對 demo_sentences.json 的每句呼叫 /parse，解析完整的再呼叫 /recommend。
//
//   node ui/collect.js --dry-run         只列出會呼叫什麼，不送出任何請求
//   node ui/collect.js                   實際收集（需先啟動後端，且後端有 GEMINI_API_KEY）
//   node ui/collect.js --limit 5         這次最多呼叫 /parse 5 次
//   node ui/collect.js --online          /recommend 真的查 TDX（需 TDX 金鑰；預設離線）
//   node ui/collect.js --api http://...  後端位址（預設 http://127.0.0.1:8000）
//
// 存過的不會重打，所以額度用完後，隔天直接再執行一次就會接著收。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    online: { type: "boolean", default: false },
    api: { type: "string", default: "http://127.0.0.1:8000" },
    limit: { type: "string", default: "20" }, // Gemini 免費方案一天 20 次
    out: { type: "string", default: here("demo_cache.json") },
  },
});

const ORIGINS = { 臺中車站: [24.1372, 120.6869], 勤美誠品: [24.151, 120.6635], 逢甲夜市: [24.1797, 120.6462] };
const { sentences } = JSON.parse(readFileSync(here("demo_sentences.json"), "utf-8"));
const cache = existsSync(args.out) ? JSON.parse(readFileSync(args.out, "utf-8")) : { parse: {}, recommend: {} };
const save = () => writeFileSync(args.out, JSON.stringify(cache, null, 1) + "\n");
const limit = Number(args.limit);

class Stop extends Error {}

async function post(path, body, timeoutMs) {
  let res, data;
  try {
    res = await fetch(args.api.replace(/\/+$/, "") + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    data = await res.json();
  } catch (e) {
    throw new Stop(`連不上後端（${args.api}），請先啟動 api/server.py：${e.message}`);
  }
  if (res.ok) return data;
  const message = `HTTP ${res.status}：${data.error}`;
  if (res.status === 400) throw new Error(message); // 只有這句有問題，換下一句
  throw new Stop(message); // 沒設金鑰、額度用完、Gemini 忙線：停下來，之後再跑
}

if (args["dry-run"]) {
  let calls = 0;
  for (const s of sentences) {
    const turns = 1 + (s.answers?.length || 0);
    const done = cache.parse[s.text] ? "（第一輪已收集）" : "";
    calls += turns;
    console.log(`${s.id} [${s.tests}] ${s.text}　最多 ${turns} 次${done}`);
  }
  console.log(`\n共 ${sentences.length} 句，/parse 最多 ${calls} 次（被追問才會用到回答）。這次沒有送出任何請求。`);
  process.exit(0);
}

let used = 0;
try {
  for (const s of sentences) {
    try {
      // 1. 解析：沒被追問就停；被追問就把下一個回答接在後面再送（後端不記狀態）
      let text = s.text;
      const answers = [...(s.answers || [])];
      let parsed;
      for (;;) {
        if (!cache.parse[text]) {
          if (used >= limit) throw new Stop(`已用到這次的上限 ${limit} 次`);
          used++;
          const response = await post("/parse", { text }, 150000);
          cache.parse[text] = { id: s.id, collected_at: new Date().toISOString(), response };
          save();
          console.log(`${s.id} 解析（第 ${used} 次）`, JSON.stringify(response.request));
        }
        parsed = cache.parse[text].response;
        if (parsed.ready || !answers.length) break;
        text += `\n${answers.shift()}`;
      }
      if (!parsed.ready) {
        console.log(`${s.id} 仍缺資料，不查推薦：${parsed.questions.map((q) => q.question).join("；")}`);
        continue;
      }
      // 2. 推薦
      const body = { ...parsed.request, origin: ORIGINS[s.origin || "臺中車站"], offline: !args.online };
      const key = JSON.stringify(body);
      if (cache.recommend[key]) continue;
      const response = await post("/recommend", body, 300000);
      cache.recommend[key] = { id: s.id, collected_at: new Date().toISOString(), response };
      save();
      const count = ["recommended", "uncertain", "rejected"].map((g) => response[g].length).join("/");
      console.log(`${s.id} 推薦：推薦/不確定/不通過 = ${count}`);
    } catch (e) {
      if (e instanceof Stop) throw e;
      console.log(`${s.id} 略過：${e.message}`);
    }
  }
  console.log("\n全部處理完。");
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  console.log(`\n停止：${e.message}\n已收集的內容有保留，之後再執行一次會接著做。`);
  process.exitCode = 1;
}
console.log(`這次呼叫 /parse ${used} 次；快取共 ${Object.keys(cache.parse).length} 筆解析、${Object.keys(cache.recommend).length} 筆推薦 → ${args.out}`);
