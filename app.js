let allAssets = [];
let selectedAsset = null;
let currentPeriod = "2A";
let currentMode = "GLOBAL";
const CACHE_KEY = "iams_dados_cache_v1";
const THEME_KEY = "iams_theme_pref";

function formatPct(val) {
  if (val === null || val === undefined) return "—";
  return `${val > 0 ? "+" : ""}${val.toFixed(2)}%`;
}

function badgeClass(status) {
  if (status === "PRIMEIRO PICO") return "pico";
  if (status === "LATERAL") return "lateral";
  return "caindo";
}

function calcScore(a) {
  let score = 0;
  if (a.status === "PRIMEIRO PICO") score += 35;
  else if (a.status === "LATERAL") score += 15;
  score += Math.max(0, Math.min(30, ((a.ret_3m || 0) + 10) * 0.75));
  score += Math.max(0, Math.min(20, (Math.abs(a.drawdown_2y || 0) - 20) * 0.4));
  score += Math.max(0, Math.min(15, ((a.vol_ratio || 1) - 0.8) * 10));
  return Math.round(Math.min(100, Math.max(0, score)));
}

function buildSparkline(history, isPos) {
  if (!history || history.length < 2) return "";
  const pts = history.slice(-24).map(d => d.value);
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const range = max - min || 1;
  const w = 68, h = 20;
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const color = isPos ? "#10b981" : "#f43f5e";
  return `<svg class="sparkline-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <polyline fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${coords}" />
  </svg>`;
}

function populateCountries(paises) {
  const select = document.getElementById("filter-pais");
  select.innerHTML = `<option value="TODOS">Todos os países</option>`;
  paises.forEach(p => {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = p;
    select.appendChild(opt);
  });
}

function renderMetrics(asset) {
  document.getElementById("asset-metrics").innerHTML = `
    <div class="metric-box"><span>Score IASM</span><strong>${asset.score}/100</strong></div>
    <div class="metric-box"><span>3 Meses</span><strong>${formatPct(asset.ret_3m)}</strong></div>
    <div class="metric-box"><span>5 Meses</span><strong>${formatPct(asset.ret_5m)}</strong></div>
    <div class="metric-box"><span>1 Ano</span><strong>${formatPct(asset.ret_1y)}</strong></div>
    <div class="metric-box"><span>2 Anos</span><strong>${formatPct(asset.ret_2y)}</strong></div>
    <div class="metric-box"><span>Queda 2A</span><strong>${formatPct(asset.drawdown_2y)}</strong></div>
    <div class="metric-box"><span>Vol vs Média</span><strong>${asset.vol_ratio}x</strong></div>
    <div class="metric-box"><span>Bolsa / Corretora</span><strong>${asset.bolsa} · ${asset.corretora}</strong></div>
  `;
}

function renderThesis(asset) {
  const badge = document.getElementById("thesis-badge");
  const content = document.getElementById("thesis-content");
  const dd = Math.abs(asset.drawdown_2y || 0).toFixed(1);
  const ret3m = asset.ret_3m || 0;
  const vol = asset.vol_ratio || 1;
  const acimaMA20 = asset.preco_atual > asset.ma20;
  const cruzouMA50 = asset.ma20 >= asset.ma50;

  let vClass = "watch", vText = "NO RADAR", resumo = "";
  if (asset.status === "PRIMEIRO PICO") {
    vClass = "buy";
    vText = "GATILHO DE COMPRA";
    resumo = `<strong>${asset.ticker}</strong> está em configuração de <em>turnaround</em>: caiu forte em 2 anos e já retomou força compradora acima da média curta.`;
  } else if (asset.status === "LATERAL") {
    vClass = "watch";
    vText = "ACUMULAÇÃO";
    resumo = `<strong>${asset.ticker}</strong> estabilizou a queda e anda de lado. Vale monitorar para entrada no rompimento com volume.`;
  } else {
    vClass = "avoid";
    vText = "EVITAR AGORA";
    resumo = `<strong>${asset.ticker}</strong> segue pressionada abaixo das médias. Melhor aguardar confirmação de fundo antes de entrar.`;
  }

  badge.className = `thesis-verdict ${vClass}`;
  badge.textContent = vText;

  content.innerHTML = `
    <p>${resumo}</p>
    <ul class="thesis-list">
      <li><strong>Desconto:</strong> ${dd}% abaixo do topo dos últimos 2 anos.</li>
      <li><strong>Média Curta (MA20):</strong> ${acimaMA20 ? `Acima da MA20 (${asset.ma20.toFixed(2)}) — força compradora ativa.` : `Abaixo da MA20 (${asset.ma20.toFixed(2)}) — falta confirmação.`}</li>
      <li><strong>Tendência (MA20 vs MA50):</strong> ${cruzouMA50 ? `MA20 igualou/cruzou acima da MA50 (${asset.ma50.toFixed(2)}).` : `MA20 ainda abaixo da MA50 (${asset.ma50.toFixed(2)}).`}</li>
      <li><strong>Volume:</strong> ${vol}x da média ${vol >= 1.15 ? "(fluxo comprador forte)." : "(abaixo do gatilho de 1.15x)."}</li>
      <li><strong>Momentum 3M:</strong> ${formatPct(ret3m)} · Score IASM <strong>${asset.score}/100</strong>.</li>
    </ul>
  `;
}

function selectAsset(asset, trElement) {
  selectedAsset = asset;
  document.querySelectorAll("#assets-tbody tr").forEach(r => r.classList.remove("selected"));
  if (trElement) trElement.classList.add("selected");

  document.getElementById("chart-title").textContent = `${asset.ticker} — ${asset.nome}`;
  document.getElementById("chart-subtitle").textContent =
    `${asset.pais} · ${asset.categoria} · Score ${asset.score}/100 · ${asset.status}`;
  renderMetrics(asset);
  renderThesis(asset);
  renderAssetChart(asset, currentPeriod);
}

function renderTable(list) {
  const tbody = document.getElementById("assets-tbody");
  tbody.innerHTML = "";
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">Nenhum ativo encontrado para esses filtros.</td></tr>`;
    return;
  }

  list.forEach((asset, idx) => {
    const tr = document.createElement("tr");
    const isPos = (asset.ret_3m || 0) >= 0;
    const scoreClass = asset.score >= 70 ? "score-pill high" : "score-pill";
    if (selectedAsset && selectedAsset.ticker === asset.ticker) tr.classList.add("selected");

    tr.innerHTML = `
      <td class="rank-num mono">${idx + 1}</td>
      <td>
        <div class="asset-cell">
          <strong>${asset.ticker}</strong>
          <small>${asset.nome}</small>
        </div>
      </td>
      <td>${asset.pais}</td>
      <td class="num mono">${asset.preco_atual.toFixed(2)}</td>
      <td class="num mono neg">${formatPct(asset.drawdown_2y)}</td>
      <td class="num mono ${isPos ? "pos" : "neg"}">${formatPct(asset.ret_3m)}</td>
      <td>${buildSparkline(asset.historico, isPos)}</td>
      <td class="num"><span class="${scoreClass}">${asset.score}</span></td>
      <td><span class="badge ${badgeClass(asset.status)}">${asset.status === "PRIMEIRO PICO" ? "1º PICO" : asset.status}</span></td>
    `;
    tr.addEventListener("click", () => selectAsset(asset, tr));
    tbody.appendChild(tr);

    if (idx === 0 && !selectedAsset) selectAsset(asset, tr);
  });
}

function applyFilters() {
  const q = document.getElementById("search-input").value.toLowerCase();
  const pais = document.getElementById("filter-pais").value;
  const sortBy = document.getElementById("sort-by").value;
  const status = document.getElementById("filter-status").value;

  let filtered = allAssets.filter(a => {
    const matchQ = a.ticker.toLowerCase().includes(q) || a.nome.toLowerCase().includes(q);
    const matchPais = pais === "TODOS" || a.pais === pais;
    const matchStatus = status === "TODOS" || a.status === status;
    const matchMode = currentMode === "COMPRAS" ? a.status === "PRIMEIRO PICO" : true;
    return matchQ && matchPais && matchStatus && matchMode;
  });

  if (sortBy === "SCORE") filtered.sort((a, b) => b.score - a.score);
  else if (sortBy === "TENDENCIA") filtered.sort((a, b) => (b.ret_3m || -999) - (a.ret_3m || -999));
  else if (sortBy === "VALOR") filtered.sort((a, b) => (a.drawdown_2y || 0) - (b.drawdown_2y || 0));
  else if (sortBy === "VOLUME") filtered.sort((a, b) => (b.vol_ratio || 0) - (a.vol_ratio || 0));
  else if (sortBy === "PRECO_ASC") filtered.sort((a, b) => a.preco_atual - b.preco_atual);

  renderTable(filtered);
}

function applyPayload(data, origem = "") {
  allAssets = (data.ativos || []).map(a => ({ ...a, score: calcScore(a) }));
  document.getElementById("kpi-total").textContent = data.total_ativos || allAssets.length;
  document.getElementById("kpi-picos").textContent = allAssets.filter(a => a.status === "PRIMEIRO PICO").length;
  document.getElementById("kpi-paises").textContent = (data.paises || []).length;

  const hora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  document.getElementById("meta-info").textContent =
    `Base: ${data.atualizado_em} · Sync ${hora}${origem ? ` (${origem})` : ""}`;

  const sel = document.getElementById("filter-pais");
  if (sel.options.length <= 1 && data.paises) populateCountries(data.paises);

  const tickerAtual = selectedAsset ? selectedAsset.ticker : null;
  applyFilters();

  if (tickerAtual) {
    const atualizado = allAssets.find(a => a.ticker === tickerAtual);
    if (atualizado) {
      selectedAsset = atualizado;
      renderMetrics(atualizado);
      renderThesis(atualizado);
      renderAssetChart(atualizado, currentPeriod);
    }
  }
}

async function loadData(manual = false) {
  const btn = document.getElementById("btn-refresh");
  if (btn && manual) btn.classList.add("loading");

  if (allAssets.length === 0) {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      try { applyPayload(JSON.parse(cached), "cache"); } catch (_) {}
    }
  }

  try {
    const resp = await fetch(`data/dados.json?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) throw new Error("Arquivo data/dados.json ainda não foi gerado.");
    const data = await resp.json();
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    applyPayload(data, manual ? "atualizado" : "auto");
  } catch (err) {
    if (allAssets.length === 0) {
      document.getElementById("meta-info").textContent = "Aguardando primeira execução do scanner";
      document.getElementById("assets-tbody").innerHTML = `<tr><td colspan="9" class="empty">${err.message}</td></tr>`;
    }
  } finally {
    if (btn && manual) btn.classList.remove("loading");
  }
}

// Alternância de Tema (Slate Escuro / Claro)
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem(THEME_KEY, theme);
  document.getElementById("theme-icon").textContent = theme === "dark" ? "☀️" : "🌙";
  document.getElementById("theme-label").textContent = theme === "dark" ? "Claro" : "Escuro";
  if (typeof updateChartTheme === "function") updateChartTheme();
}

applyTheme(localStorage.getItem(THEME_KEY) || "dark");
document.getElementById("btn-theme").addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

// Rail Navigation (Global / Países / Top Compras)
document.querySelectorAll(".rail-nav .rail-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".rail-nav .rail-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentMode = btn.dataset.mode;

    if (currentMode === "GLOBAL") {
      document.getElementById("filter-pais").value = "TODOS";
      document.getElementById("filter-status").value = "TODOS";
    } else if (currentMode === "COMPRAS") {
      document.getElementById("filter-status").value = "PRIMEIRO PICO";
      document.getElementById("sort-by").value = "SCORE";
    } else if (currentMode === "PAIS") {
      const sel = document.getElementById("filter-pais");
      if (sel.value === "TODOS" && sel.options.length > 1) sel.selectedIndex = 1;
      sel.focus();
    }
    selectedAsset = null;
    applyFilters();
  });
});

// Filtros & Período
document.getElementById("search-input").addEventListener("input", applyFilters);
document.getElementById("filter-pais").addEventListener("change", () => { selectedAsset = null; applyFilters(); });
document.getElementById("sort-by").addEventListener("change", () => { selectedAsset = null; applyFilters(); });
document.getElementById("filter-status").addEventListener("change", () => { selectedAsset = null; applyFilters(); });

document.querySelectorAll(".period-buttons button").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".period-buttons button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentPeriod = btn.dataset.period;
    if (selectedAsset) renderAssetChart(selectedAsset, currentPeriod);
  });
});

document.getElementById("btn-refresh").addEventListener("click", () => loadData(true));

// Command Palette (Ctrl + K)
const cmdOverlay = document.getElementById("cmd-overlay");
const cmdInput = document.getElementById("cmd-input");
const cmdResults = document.getElementById("cmd-results");

function openCmd() {
  cmdOverlay.classList.remove("hidden");
  cmdInput.value = "";
  renderCmdResults("");
  cmdInput.focus();
}

function closeCmd() {
  cmdOverlay.classList.add("hidden");
}

function renderCmdResults(term) {
  const q = term.toLowerCase();
  const matches = allAssets
    .filter(a => a.ticker.toLowerCase().includes(q) || a.nome.toLowerCase().includes(q) || a.pais.toLowerCase().includes(q))
    .slice(0, 12);

  cmdResults.innerHTML = matches.length
    ? matches.map(a => `
        <li data-ticker="${a.ticker}">
          <div><strong class="mono">${a.ticker}</strong> <small>${a.nome}</small></div>
          <small>${a.pais} · ${a.score} pts</small>
        </li>
      `).join("")
    : `<li style="color:var(--text-muted);cursor:default;">Nenhum ativo encontrado</li>`;

  cmdResults.querySelectorAll("li[data-ticker]").forEach(li => {
    li.addEventListener("click", () => {
      const asset = allAssets.find(a => a.ticker === li.dataset.ticker);
      if (asset) selectAsset(asset, null);
      closeCmd();
    });
  });
}

document.getElementById("cmd-trigger").addEventListener("click", openCmd);
document.getElementById("btn-cmd").addEventListener("click", openCmd);
cmdInput.addEventListener("input", e => renderCmdResults(e.target.value));
cmdOverlay.addEventListener("click", e => { if (e.target === cmdOverlay) closeCmd(); });

document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openCmd();
  } else if (e.key === "Escape") {
    closeCmd();
  }
});

// Relógio BRT no rodapé
function updateClock() {
  document.getElementById("clock-brt").textContent =
    new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" }) + " BRT";
}
updateClock();
setInterval(updateClock, 1000);

// Câmbio USD/EUR ao vivo (AwesomeAPI)
async function loadFXRates() {
  try {
    const resp = await fetch("https://economia.awesomeapi.com.br/last/USD-BRL,EUR-BRL");
    const data = await resp.json();

    if (data.USDBRL) {
      const pct = parseFloat(data.USDBRL.pctChange);
      document.getElementById("usd-price").textContent = parseFloat(data.USDBRL.bid).toFixed(2);
      const el = document.getElementById("usd-var");
      el.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
      el.className = `fx-var mono ${pct >= 0 ? "pos" : "neg"}`;
    }

    if (data.EURBRL) {
      const pct = parseFloat(data.EURBRL.pctChange);
      document.getElementById("eur-price").textContent = parseFloat(data.EURBRL.bid).toFixed(2);
      const el = document.getElementById("eur-var");
      el.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
      el.className = `fx-var mono ${pct >= 0 ? "pos" : "neg"}`;
    }
  } catch (_) {}
}

loadData(false);
setInterval(() => loadData(false), 300000);
loadFXRates();
setInterval(loadFXRates, 30000);
