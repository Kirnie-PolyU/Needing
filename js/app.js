// ============================================================
// 真实需求雷达 · 交互逻辑
// ============================================================

const STORAGE_KEY = "need_radar_custom_demands";

// 内置数据 + 用户本地录入的数据
function loadAllDemands() {
  let custom = [];
  try {
    custom = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (e) {
    custom = [];
  }
  return [...DEMANDS, ...custom];
}

function saveCustom(custom) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));
}

function getCustom() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (e) {
    return [];
  }
}

// ---------- 状态 ----------
let state = {
  keyword: "",
  industry: "",
  platform: "",
  sort: "heat"
};

// ---------- 渲染 ----------
const grid = document.getElementById("grid");
const empty = document.getElementById("empty");

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderStats(list) {
  const industries = new Set(list.map(d => d.industry)).size;
  const platforms = new Set(list.flatMap(d => d.platforms || [])).size;
  const sources = list.reduce((n, d) => n + (d.sources ? d.sources.length : 1), 0);
  const avgHeat = list.length
    ? Math.round(list.reduce((s, d) => s + (d.heat || 0), 0) / list.length)
    : 0;
  document.getElementById("stats").innerHTML = `
    <div class="stat"><div class="num">${list.length}</div><div class="label">条真实需求</div></div>
    <div class="stat"><div class="num">${industries}</div><div class="label">覆盖行业</div></div>
    <div class="stat"><div class="num">${platforms}</div><div class="label">来源平台</div></div>
    <div class="stat"><div class="num">${sources}</div><div class="label">条可核实来源</div></div>
    <div class="stat"><div class="num">${avgHeat}</div><div class="label">平均热度</div></div>
  `;
}

function renderChips(list) {
  const all = loadAllDemands();
  const industries = [...new Set(all.map(d => d.industry))];
  const wrap = document.getElementById("industryChips");
  wrap.innerHTML =
    `<button class="chip ${state.industry === "" ? "active" : ""}" data-ind="">全部行业</button>` +
    industries.map(ind =>
      `<button class="chip ${state.industry === ind ? "active" : ""}" data-ind="${escapeHtml(ind)}">${escapeHtml(ind)}</button>`
    ).join("");
}

// 供录入表单使用的行业下拉（改用普通 select，避免 datalist 在弹窗内定位异常）
function renderIndustryOptions() {
  const industries = [...new Set(loadAllDemands().map(d => d.industry))];
  const sel = document.getElementById("industrySelect");
  const cur = sel.value;
  sel.innerHTML = `<option value="" disabled>请选择行业</option>` +
    industries.map(i => `<option value="${escapeHtml(i)}">${escapeHtml(i)}</option>`).join("") +
    `<option value="__new__">➕ 新行业…</option>`;
  // 重新渲染后保留已选值
  if (cur && [...sel.options].some(o => o.value === cur)) sel.value = cur;
}

function renderPlatforms() {
  const all = loadAllDemands();
  const platforms = [...new Set(all.flatMap(d => d.platforms || []))];
  const sel = document.getElementById("platformSelect");
  const cur = sel.value;
  sel.innerHTML = `<option value="">全部来源平台</option>` +
    platforms.map(p => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
  sel.value = cur;
}

function heatHtml(heat) {
  return `
    <div class="heat">
      <span class="heat-label">🔥 热度</span>
      <div class="bar"><span style="width:${heat}%"></span></div>
      <span class="val">${heat}</span>
    </div>`;
}

function cardHtml(d) {
  const color = INDUSTRY_COLORS[d.industry] || "#2563eb";
  const platforms = (d.platforms || []).map(p => `<span class="tag-platform">${escapeHtml(p)}</span>`).join("");
  const evidenceHtml = d.evidence && d.evidence.length
    ? `<div class="evidence"><div class="e-title">📊 数据证据</div><ul>${d.evidence.map(e => `<li>${escapeHtml(e)}</li>`).join("")}</ul></div>`
    : "";
  const oppHtml = d.opportunity
    ? `<div class="opp"><strong>💡 开发机会：</strong>${escapeHtml(d.opportunity)}</div>`
    : "";
  const quoteHtml = d.quote ? `<div class="quote">“${escapeHtml(d.quote)}”</div>` : "";
  const sourceHtml = (d.sources && d.sources.length
    ? d.sources
    : (d.sourceUrl ? [{ name: "查看来源", url: d.sourceUrl }] : [])
  ).map(s => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener" title="${escapeHtml(s.url)}">🔗 ${escapeHtml(s.name)}</a>`).join("");

  return `
    <article class="card" style="border-top-color:${color}">
      <div class="card-tags">
        <span class="tag-industry" style="background:${color}">${escapeHtml(d.industry)}</span>
        ${platforms}
      </div>
      <h3>${escapeHtml(d.title)}</h3>
      <div class="user-line">👥 目标人群：${escapeHtml(d.user || "—")}</div>
      <p class="summary">${escapeHtml(d.summary)}</p>
      ${quoteHtml}
      ${evidenceHtml}
      ${oppHtml}
      ${heatHtml(d.heat || 0)}
      <div class="card-foot">
        <span class="date">采集于 ${escapeHtml(d.date || "—")}${d.custom ? " · 本地录入" : ""}</span>
        <span class="source-links">${sourceHtml}${d.custom ? `<button class="btn-del" data-del="${d.id}" title="删除">🗑</button>` : ""}</span>
      </div>
    </article>`;
}

function filterSort() {
  let list = loadAllDemands();

  if (state.industry) list = list.filter(d => d.industry === state.industry);
  if (state.platform) list = list.filter(d => (d.platforms || []).includes(state.platform));
  if (state.keyword) {
    const kw = state.keyword.toLowerCase();
    list = list.filter(d =>
      [d.title, d.summary, d.quote, d.industry, d.opportunity, (d.evidence || []).join(" ")]
        .join(" ").toLowerCase().includes(kw)
    );
  }

  if (state.sort === "heat") list.sort((a, b) => (b.heat || 0) - (a.heat || 0));
  else if (state.sort === "date") list.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  else list.sort((a, b) => a.industry.localeCompare(b.industry, "zh"));

  return list;
}

function render() {
  const list = filterSort();
  renderStats(loadAllDemands());
  renderChips(list);
  renderIndustryOptions();
  renderPlatforms();
  grid.innerHTML = list.map(cardHtml).join("");
  empty.hidden = list.length > 0;
}

// ---------- 事件 ----------
document.getElementById("searchInput").addEventListener("input", e => {
  state.keyword = e.target.value.trim();
  render();
});

document.getElementById("sortSelect").addEventListener("change", e => {
  state.sort = e.target.value;
  render();
});

document.getElementById("platformSelect").addEventListener("change", e => {
  state.platform = e.target.value;
  render();
});

document.getElementById("industryChips").addEventListener("click", e => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  state.industry = chip.dataset.ind;
  render();
});

// 删除本地录入的需求
grid.addEventListener("click", e => {
  const btn = e.target.closest("[data-del]");
  if (!btn) return;
  const id = Number(btn.dataset.del);
  if (!confirm("确定删除这条本地录入的需求吗？")) return;
  saveCustom(getCustom().filter(d => d.id !== id));
  render();
});

// ---------- 录入弹窗 ----------
const mask = document.getElementById("modalMask");
const form = document.getElementById("demandForm");
const industrySelect = document.getElementById("industrySelect");
const industryNew = document.getElementById("industryNew");

function openModal() { mask.hidden = false; form.title.focus(); }
function closeModal() {
  mask.hidden = true;
  form.reset();
  industryNew.hidden = true; // reset 不会恢复 hidden 属性，需手动处理
}

// 选择“➕ 新行业…”时切换为手动输入
industrySelect.addEventListener("change", () => {
  const isNew = industrySelect.value === "__new__";
  industryNew.hidden = !isNew;
  industryNew.required = isNew;
  if (isNew) industryNew.focus();
});

document.getElementById("btnAdd").addEventListener("click", openModal);
document.getElementById("btnCloseModal").addEventListener("click", closeModal);
document.getElementById("btnCancel").addEventListener("click", closeModal);
mask.addEventListener("click", e => { if (e.target === mask) closeModal(); });

form.addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(form);
  // 行业：下拉选中值；选“➕ 新行业…”时取手动输入
  const industry = industrySelect.value === "__new__"
    ? industryNew.value.trim()
    : industrySelect.value;
  if (!industry) { alert("请选择或输入所属行业"); return; }
  const custom = getCustom();
  custom.push({
    id: Date.now(),
    title: f.get("title").trim(),
    industry: industry,
    heat: Math.min(100, Math.max(0, Number(f.get("heat")) || 0)),
    platforms: (f.get("platforms") || "").split(/[,，]/).map(s => s.trim()).filter(Boolean),
    user: (f.get("user") || "").trim(),
    summary: f.get("summary").trim(),
    quote: (f.get("quote") || "").trim(),
    evidence: (f.get("evidence") || "").split(/\n+/).map(s => s.trim()).filter(Boolean),
    opportunity: (f.get("opportunity") || "").trim(),
    sourceUrl: f.get("sourceUrl").trim(),
    date: new Date().toISOString().slice(0, 7),
    custom: true
  });
  saveCustom(custom);
  closeModal();
  render();
  alert("已保存！这条需求保存在浏览器本地，可点击“导出 JSON”备份。");
});

// ---------- 导出 ----------
document.getElementById("btnExport").addEventListener("click", () => {
  const data = JSON.stringify(loadAllDemands(), null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "real-demands.json";
  a.click();
  URL.revokeObjectURL(a.href);
});

// ---------- 实时检索最新需求 ----------
const hotMask = document.getElementById("hotMask");
const hotList = document.getElementById("hotList");
const hotMeta = document.getElementById("hotMeta");
const hotKw = document.getElementById("hotKw");
let hotItems = []; // 当前检索结果缓存

function openHot() { hotMask.hidden = false; }
function closeHot() { hotMask.hidden = true; }

async function fetchHot() {
  openHot();
  hotMeta.textContent = "";
  hotList.innerHTML = `<div class="hot-loading">⏳ 正在检索微博热搜 / 知乎热榜 / 百度热搜 / 头条热榜，请稍候…</div>`;
  try {
    const kw = hotKw.value.trim();
    const res = await fetch("/api/hot" + (kw ? "?kw=" + encodeURIComponent(kw) : ""));
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    hotItems = data.items || [];
    if (!hotItems.length) {
      hotList.innerHTML = `<div class="hot-loading">未找到匹配条目，换个关键词试试。</div>`;
    } else {
      hotList.innerHTML = hotItems.map((it, i) => `
        <div class="hot-item ${it.needSignal ? "need" : ""}">
          <span class="h-platform">${escapeHtml(it.platform)}</span>
          <div class="h-main">
            <div class="h-title">${escapeHtml(it.title)}${it.needSignal ? '<span class="h-signal">● 需求信号</span>' : ""}</div>
            ${it.desc ? `<div class="h-desc">${escapeHtml(it.desc)}</div>` : ""}
          </div>
          <span class="h-heat">🔥${it.heat}</span>
          <span class="h-actions">
            ${it.url ? `<a href="${escapeHtml(it.url)}" target="_blank" rel="noopener">原文</a>` : ""}
            <button class="h-add" data-add="${i}">加入看板</button>
          </span>
        </div>`).join("");
    }
    hotMeta.textContent = "数据源状态：" +
      Object.entries(data.meta || {}).map(([k, v]) => `${k}(${v})`).join(" · ") +
      "；检索时间：" + new Date(data.fetchedAt).toLocaleString("zh-CN");
  } catch (e) {
    hotList.innerHTML = `<div class="hot-error">检索失败：${escapeHtml(String(e.message || e))}<br/><br/>请确认已用 <b>node server.js</b> 启动本地服务（实时检索需要服务端代理抓取各平台榜单）。</div>`;
  }
}

// 将检索到的条目预填进录入表单
function prefillFromHot(idx) {
  const it = hotItems[idx];
  if (!it) return;
  form.reset();
  form.title.value = it.title;
  form.summary.value = it.desc || "";
  form.platforms.value = it.platform;
  form.heat.value = it.heat;
  if (it.url) form.sourceUrl.value = it.url;
  // 行业留给用户选择
  industryNew.hidden = true;
  industryNew.required = false;
  closeHot();
  openModal();
}

document.getElementById("btnFetchHot").addEventListener("click", fetchHot);
document.getElementById("btnReFetch").addEventListener("click", fetchHot);
document.getElementById("btnCloseHot").addEventListener("click", closeHot);
hotMask.addEventListener("click", e => { if (e.target === hotMask) closeHot(); });
hotKw.addEventListener("keydown", e => { if (e.key === "Enter") fetchHot(); });
hotList.addEventListener("click", e => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  prefillFromHot(Number(btn.dataset.add));
});

// ---------- 启动 ----------
render();
