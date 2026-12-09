// 地址／地標 → 經緯度，用 OpenStreetMap 的 Nominatim（免金鑰）。
// 使用規範：每秒最多 1 次、不可邊打字邊查、需標示資料來源。搜尋的文字會送到該服務。
// 限制：臺中的門牌資料很少，查不到門牌時退而查路段（結果標 approximate）。

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const TAICHUNG = "120.45,24.45,121.05,23.99"; // 只找臺中範圍
const INTERVAL = 1100;

const seen = new Map(); // 查過的不重打
let lastCall = 0;

/** 依序要嘗試的查詢字串：原文 → 去掉門牌 → 去掉縣市區 → 去掉「幾段」。 */
export function queryVariants(text) {
  const full = text.trim();
  const road = full.replace(/[0-9０-９]+([之\-][0-9０-９]+)?[號巷弄].*$/, "").trim();
  const short = road.replace(/^[臺台]中市/, "").replace(/^[^路街道段]{1,2}區/, "").trim();
  const noSection = short.replace(/[一二三四五六七八九十]段$/, "");
  return [...new Set([full, road, short, noSection].filter((q) => q.length >= 2))];
}

async function lookup(q, fetchFn, interval) {
  if (seen.has(q)) return seen.get(q);
  const wait = lastCall + interval - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const params = new URLSearchParams({ q, format: "jsonv2", limit: "5", countrycodes: "tw",
    "accept-language": "zh-TW", viewbox: TAICHUNG, bounded: "1" });
  const res = await fetchFn(`${ENDPOINT}?${params}`);
  if (!res.ok) throw new Error(`地址查詢服務回應 HTTP ${res.status}`);
  const places = (await res.json()).map((d) => {
    const parts = d.display_name.split(",").map((p) => p.trim());
    return { name: parts[0], detail: parts.slice(1, 4).join("、"), lat: Number(d.lat), lng: Number(d.lon) };
  });
  seen.set(q, places);
  return places;
}

/** 回傳 { places, approximate, used }。approximate 表示用縮短後的字串才找到，不是原本輸入的位置。 */
export async function searchPlaces(text, { fetchFn = fetch, interval = INTERVAL } = {}) {
  const variants = queryVariants(text);
  for (const [i, q] of variants.entries()) {
    const places = await lookup(q, fetchFn, interval);
    if (places.length) return { places, approximate: i > 0, used: q };
  }
  return { places: [], approximate: false, used: null };
}
