// ============================================================
// 真实需求雷达 · 本地服务
// 1. 托管静态页面
// 2. /api/hot 实时聚合 微博热搜 / 知乎热榜 / 百度热搜 / 头条热榜，
//    并标记含"需求信号"（需求/吐槽/求助/求推荐……）的条目
// 启动：node server.js
// ============================================================

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = 8686;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

// ---------- Cookie 配置（微博/知乎需要登录态才能抓取）----------
// 在项目根目录创建 cookies.json：{ "weibo": "SUB=xxx; ...", "zhihu": "z_c0=xxx; ..." }
// 获取方式：浏览器登录对应网站 → F12 → Network → 任意请求 → Request Headers 里复制 Cookie
let COOKIES = {};
try {
  COOKIES = JSON.parse(fs.readFileSync(path.join(__dirname, "cookies.json"), "utf-8"));
  console.log("🍪 已加载 cookies.json（可用源：" + Object.keys(COOKIES).join(", ") + "）");
} catch (e) {
  console.log("ℹ️ 未配置 cookies.json，微博/知乎热榜可能无法抓取（百度/头条不受影响）");
}

// ---------- 需求信号关键词 ----------
const NEED_WORDS = [
  "需求", "求助", "求推荐", "求问", "吐槽", "痛点", "希望", "能不能",
  "怎么办", "怎么解决", "如何", "有没有", "为什么", "难", "贵", "坑",
  "麻烦", "崩溃", "离谱", "避雷", "维权", "退款", "投诉", "建议"
];

function hasNeedSignal(text) {
  return NEED_WORDS.some(w => text.includes(w));
}

// ---------- 通用抓取 ----------
async function fetchText(url, headers = {}) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "*/*", ...headers },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchJson(url, headers = {}) {
  const text = await fetchText(url, headers);
  return JSON.parse(text);
}

// 按榜单名次折算热度（0-100）
function rankHeat(rank) {
  return Math.max(40, Math.min(98, 98 - rank * 3));
}

// ---------- 数据源适配器 ----------
// 微博热搜
async function getWeibo() {
  const data = await fetchJson("https://weibo.com/ajax/side/hotSearch", {
    Cookie: COOKIES.weibo || "", Referer: "https://weibo.com/"
  });
  const list = (data.data && data.data.realtime) || [];
  return list
    .filter(it => it.category !== "get" && !it.is_ad) // 过滤广告位
    .slice(0, 25)
    .map((it, i) => ({
      platform: "微博",
      title: it.word || it.note || "",
      desc: it.note || "",
      url: `https://s.weibo.com/weibo?q=${encodeURIComponent("#" + (it.word || "") + "#")}`,
      heat: rankHeat(i),
      rank: i
    }));
}

// 知乎热榜
async function getZhihu() {
  const data = await fetchJson(
    "https://www.zhihu.com/api/v3/feed/topstory/hot-lists/total?limit=25",
    { Cookie: COOKIES.zhihu || "", Referer: "https://www.zhihu.com/hot" }
  );
  return (data.data || []).slice(0, 25).map((it, i) => {
    const t = it.target || {};
    return {
      platform: "知乎",
      title: t.title || "",
      desc: (t.excerpt || "").slice(0, 100),
      url: t.url ? t.url.replace("api.zhihu.com/questions", "www.zhihu.com/question") : "",
      heat: rankHeat(i),
      rank: i
    };
  });
}

// 百度热搜（页面内嵌 JSON）
async function getBaidu() {
  const html = await fetchText("https://top.baidu.com/board?tab=realtime");
  const m = html.match(/<!--s-data:(.*?)-->/s);
  if (!m) throw new Error("未找到 s-data");
  const data = JSON.parse(m[1]);
  const content = (data.data && data.data.cards && data.data.cards[0].content) || [];
  return content.slice(0, 25).map((it, i) => ({
    platform: "百度",
    title: it.word || it.query || "",
    desc: it.desc || "",
    url: it.url || `https://www.baidu.com/s?wd=${encodeURIComponent(it.word || "")}`,
    heat: rankHeat(i),
    rank: i
  }));
}

// 头条热榜
async function getToutiao() {
  const data = await fetchJson(
    "https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc"
  );
  return (data.data || []).slice(0, 25).map((it, i) => ({
    platform: "头条",
    title: it.Title || "",
    desc: "",
    url: it.Url || "",
    heat: rankHeat(i),
    rank: i
  }));
}

// ---------- /api/hot ----------
async function handleHot(req, res) {
  const kw = new URL(req.url, "http://x").searchParams.get("kw") || "";
  const sources = [
    ["微博热搜", getWeibo],
    ["知乎热榜", getZhihu],
    ["百度热搜", getBaidu],
    ["头条热榜", getToutiao]
  ];

  const settled = await Promise.allSettled(sources.map(([, fn]) => fn()));
  const meta = {};
  let items = [];
  settled.forEach((r, i) => {
    const [name] = sources[i];
    if (r.status === "fulfilled") {
      meta[name] = r.value.length;
      items = items.concat(r.value);
    } else {
      meta[name] = "抓取失败: " + String(r.reason && r.reason.message || r.reason);
    }
  });

  // 需求信号标记 + 关键词过滤
  items = items
    .map(it => ({ ...it, needSignal: hasNeedSignal(it.title + " " + it.desc) }))
    .filter(it => it.title)
    .filter(it => !kw || (it.title + it.desc).includes(kw));

  // 含需求信号的排前面，其次按热度
  items.sort((a, b) => (b.needSignal - a.needSignal) || (b.heat - a.heat));
  items = items.slice(0, 60);

  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ items, meta, fetchedAt: new Date().toISOString() }, null, 0));
}

// ---------- 静态文件 ----------
function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (urlPath === "/") urlPath = "/index.html";
  const filePath = path.normalize(path.join(__dirname, urlPath));
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403); res.end("Forbidden"); return;
  }
  fs.readFile(filePath, (err, buf) => {
    if (err) { res.writeHead(404); res.end("Not Found"); return; }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream"
    });
    res.end(buf);
  });
}

// ---------- 启动 ----------
http.createServer((req, res) => {
  if (req.url.startsWith("/api/hot")) {
    handleHot(req, res).catch(e => {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: String(e) }));
    });
    return;
  }
  serveStatic(req, res);
}).listen(PORT, () => {
  console.log(`✅ 真实需求雷达已启动: http://localhost:${PORT}`);
});
