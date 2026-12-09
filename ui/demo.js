// Demo 模式：解析與推薦都從 collect.js 收集的快取讀，不呼叫任何服務。
// 快取格式：{ parse: { 送出的文字: {id, collected_at, response} }, recommend: { 請求 JSON: {id, response} } }
// 只回傳「條件完全相符」的預存結果；對不上就回 null，不拿別句的結果充數。

const DAY = 86400000;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const WEEK = "日一二三四五六";

const pad = (n) => String(n).padStart(2, "0");
const dayOnly = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const norm = (text) => text.split("\n").map((l) => l.replace(/\s+/g, "")).filter(Boolean).join("\n");

/** 預存的日期要往後移幾天：說「明天」移實際天數；說「週六」移整週以保持星期；寫死日期的不移。 */
export function shiftDays(sentence, collectedAt, now = new Date()) {
  if (/\d{1,2}[/月]\d{1,2}/.test(sentence)) return 0;
  const days = Math.round((dayOnly(now) - dayOnly(new Date(collectedAt))) / DAY);
  return /(週|星期|禮拜)[一二三四五六日天]/.test(sentence) ? Math.ceil(days / 7) * 7 : days;
}

const shiftIso = (iso, days) => ymd(addDays(new Date(`${iso.slice(0, 10)}T00:00`), days)) + iso.slice(10);

/** 把物件裡所有「日期T時間」字串移 days 天。 */
function shiftAll(value, days) {
  if (typeof value === "string") return ISO.test(value) ? shiftIso(value, days) : value;
  if (Array.isArray(value)) return value.map((v) => shiftAll(v, days));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftAll(v, days)]));
  }
  return value;
}

// 補問與提醒裡的「12/05（週六）」也要跟著移
function shiftText(text, days, year) {
  return text.replace(/(\d{2})\/(\d{2})(（週[一二三四五六日]）)?/g, (all, m, d, week) => {
    const date = addDays(new Date(year, m - 1, d), days);
    return `${pad(date.getMonth() + 1)}/${pad(date.getDate())}${week ? `（週${WEEK[date.getDay()]}）` : ""}`;
  });
}

const findKey = (cache, text) => Object.keys(cache.parse).find((k) => norm(k) === norm(text));

/** 有預存的例句（第一輪的原句），依編號排序。 */
export function demoSentences(cache) {
  return Object.entries(cache.parse)
    .filter(([text]) => !text.includes("\n"))
    .sort(([, a], [, b]) => a.id.localeCompare(b.id))
    .map(([text, entry]) => ({ id: entry.id, text }));
}

/** 被追問時，預存過的下一個回答。 */
export function nextAnswer(cache, text) {
  const prefix = norm(text) + "\n";
  const key = Object.keys(cache.parse).find((k) => norm(k).startsWith(prefix));
  return key ? key.split("\n")[text.split("\n").length] : null;
}

// 兩句解析出相同條件時，推薦只會存一份，所以找不到自己的編號時改用條件比對
function originOf(cache, id, request) {
  const keys = Object.keys(cache.recommend);
  const same = (k) => {
    const s = JSON.parse(k);
    return ["context", "budget", "depart", "meal_min"].every((f) => s[f] === request[f]);
  };
  const key = keys.find((k) => cache.recommend[k].id === id) || keys.find(same);
  return key ? JSON.parse(key).origin : null;
}

export function demoParse(cache, text, now = new Date()) {
  const key = findKey(cache, text);
  if (!key) return null;
  const entry = cache.parse[key];
  const days = shiftDays(key, entry.collected_at, now);
  const year = new Date(entry.collected_at).getFullYear();
  const r = entry.response;
  return {
    ...r,
    request: shiftAll(r.request, days),
    questions: r.questions.map((q) => ({ ...q, question: shiftText(q.question, days, year) })),
    notes: r.notes,
    demo_origin: r.ready ? originOf(cache, entry.id, r.request) : null,
  };
}

/** body：{context, budget, depart, origin:[lat,lng], meal_min?}。回傳 /recommend 回應或 null。 */
export function demoRecommend(cache, body, now = new Date()) {
  for (const [key, entry] of Object.entries(cache.recommend)) {
    const stored = JSON.parse(key);
    if (stored.context !== body.context || stored.budget !== body.budget) continue;
    if ((stored.meal_min ?? null) !== (body.meal_min ?? null)) continue;
    if (stored.origin.some((v, i) => Math.abs(v - body.origin[i]) > 1e-4)) continue;
    // 日期要用「解析出這個出發時間的那一句」來換算（推薦可能是隔天才收到的）
    const source = Object.entries(cache.parse).find(([, p]) => p.id === entry.id && p.response.ready);
    if (!source) continue;
    const days = shiftDays(source[0], source[1].collected_at, now);
    if (shiftIso(stored.depart, days) !== body.depart) continue;
    return shiftAll(entry.response, days);
  }
  return null;
}
