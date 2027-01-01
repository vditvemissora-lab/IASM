let allAssets = [];
let selectedAsset = null;
let currentPeriod = "2A";
let currentMode = "GLOBAL"; // GLOBAL | PAIS | COMPRAS

function formatPct(val) {
  if (val === null || val === undefined) return "—";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(2)}%`;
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

  const ret3m = a.ret_3m || 0;
  score += Math.max(0, Math.min(30, (ret3m + 10) * 0.75));

  const dd = Math.abs(a.drawdown_2y || 0);
  score += Math.max(0, Math.min(20, (dd - 20) * 0.4));

  const vol = a.vol_ratio || 1;
  score += Math.max(0, Math.min(15, (vol - 0.8) * 10));

  return Math.round(Math.min(100, Math.max(0, score)));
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
  const container = document.getElementById("asset-metrics");
  container.innerHTML = `
    <div class="metric-box"><span>Score IASM</span><strong>${asset.score}/100</strong></div>
    <div class="metric-box"><span>3 Meses</span><strong>${formatPct(asset.ret_3m)}</strong></div>
    <div class="metric-box"><span>5 Meses</span><strong>${formatPct(asset.ret_5m)}</strong></div>
    <div class="metric-box"><span>1 Ano</span><strong>${formatPct(asset.ret_1y)}</strong></div>
    <div class="metric-box"><span>2 Anos</span><strong>${formatPct(asset.ret_2y)}</strong></div>
    <div class="metric-box"><span>Queda do topo (2A)</span><strong>${formatPct(asset.drawdown_2y)}</strong></div>
    <div class="metric-box"><span>Volume vs Média</span><strong>${asset.vol_ratio}x</strong></div>
    <div class="metric-box"><span>Bolsa / Corretora</span><strong>${asset.bolsa} · ${asset.corretora}</strong></div>
  `;
}

function renderThesis(asset) {
  const container = document.getElementById("thesis-content");
  if (!container) return;

  const dd = Math.abs(asset.drawdown_2y || 0).toFixed(1);
  const ret3m = asset.ret_3m !== null && asset.ret_3m !== undefined ? asset.ret_3m : 0;
  const vol = asset.vol_ratio || 1;
  const acimaMA20 = asset.preco_atual > asset.ma20;
  const cruzouMA50 = asset.ma20 >= asset.ma50;

  let verdictClass = "watch";
  let verdictText = "⏳ AGUARDAR CONFIRMAÇÃO";
  let resumo = "";

  if (asset.status === "PRIMEIRO PICO") {
    verdictClass = "buy";
    verdictText = "🔥 GATILHO DE COMPRA (PRIMEIRO PICO)";
    resumo = `<strong>${asset.ticker}</strong> está em um ponto clássico de <em>turnaround</em> (virada de tendência): caiu forte nos últimos 2 anos e agora já está mostrando força compradora real acima da média curta.`;
  } else if (asset.status === "LATERAL") {
    verdictClass = "watch";
    verdictText = "👀 NO RADAR (ACUMULAÇÃO)";
    resumo = `<strong>${asset.ticker}</strong> parou de despencar e está formando fundo lateral. Ainda não confirmou a explosão de volume, mas vale deixar no radar para entrar no rompimento.`;
  } else {
    verdictClass = "avoid";
    verdictText = "⚠️ EVITAR POR ENQUANTO (FACAS CAINDO)";
    resumo = `Apesar de muito descontada, <strong>${asset.ticker}</strong> ainda está em tendência de queda abaixo das médias. O ideal é esperar ela virar para cima antes de comprar.`;
  }

  const pontos = [];
  pontos.push(`<strong>Desconto (Valor):</strong> Está <strong>${dd}% abaixo do topo</strong> dos últimos 2 anos, oferecendo assimetria caso recupere parte da alta histórica.`);
  pontos.push(
    acimaMA20
      ? `<strong>Preço vs Média Curta (MA20):</strong> Negociando <strong>acima da MA20 (${asset.ma20.toFixed(2)})</strong>, o que indica que os compradores assumiram o controle no curto prazo.`
      : `<strong>Preço vs Média Curta (MA20):</strong> Ainda <strong>abaixo da MA20 (${asset.ma20.toFixed(2)})</strong> — falta força compradora para confirmar a virada.`
  );
  pontos.push(
    cruzouMA50
      ? `<strong>Tendência (MA20 vs MA50):</strong> A média rápida já igualou ou cruzou acima da média longa (${asset.ma50.toFixed(2)}), reforçando reversão positiva.`
      : `<strong>Tendência (MA20 vs MA50):</strong> A média curta ainda está abaixo da média de 50 dias (${asset.ma50.toFixed(2)}); a recuperação ainda é inicial.`
  );
  pontos.push(
    vol >= 1.15
      ? `<strong>Volume (Fluxo Institucional):</strong> Volume <strong>${vol}x acima da média</strong> — sinal forte de entrada de dinheiro grande apoiando o movimento.`
      : `<strong>Volume (Fluxo):</strong> Volume em <strong>${vol}x da média</strong>. Um aumento acima de 1.15x deixaria o sinal de compra bem mais confiável.`
  );
  pontos.push(
    `<strong>Momentum (3 meses):</strong> Retorno de <strong>${formatPct(ret3m)}</strong> no trimestre, compondo um <strong>Score IASM de ${asset.score}/100</strong>.`
  );

  container.innerHTML = `
    <span class="thesis-verdict ${verdictClass}">${verdictText}</span>
    <p>${resumo}</p>
    <ul class="thesis-list">
      ${pontos.map(p => `<li>${p}</li>`).join("")}
    </ul>
  `;
}

function selectAsset(asset, trElement) {
  selectedAsset = asset;
  document.querySelectorAll("#assets-tbody tr").forEach(r => r.classList.remove("selected"));
  if (trElement) trElement.classList.add("selected");

  document.getElementById("chart-title").textContent = `${asset.ticker} — ${asset.nome}`;
  document.getElementById("chart-subtitle").textContent =
    `${asset.pais} | ${asset.categoria} | Score: ${asset.score}/100 | Status: ${asset.status}`;
  renderMetrics(asset);
  renderThesis(asset);
  renderAssetChart(asset, currentPeriod);
}

function renderTable(list) {
  const tbody = document.getElementById("assets-tbody");
  tbody.innerHTML = "";

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">Nenhum ativo encontrado para esses filtros.</td></tr>`;
    return;
  }

  list.forEach((asset, idx) => {
    const tr = document.createElement("tr");
    const ret3mClass = (asset.ret_3m || 0) >= 0 ? "pos" : "neg";
    const scoreClass = asset.score >= 70 ? "score-pill high" : "score-pill";

    tr.innerHTML = `
      <td class="rank-num">${idx + 1}º</td>
      <td><strong>${asset.ticker}</strong></td>
      <td>${asset.pais}</td>
      <td>${asset.preco_atual.toFixed(2)}</td>
      <td class="neg">${formatPct(asset.drawdown_2y)}</td>
      <td class="${ret3mClass}">${formatPct(asset.ret_3m)}</td>
      <td><span class="${scoreClass}">${asset.score}</span></td>
      <td><span class="badge ${badgeClass(asset.status)}">${asset.status}</span></td>
    `;
    tr.addEventListener("click", () => selectAsset(asset, tr));
    tbody.appendChild(tr);

    if (idx === 0 && !selectedAsset) {
      selectAsset(asset, tr);
    }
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

  if (sortBy === "SCORE") {
    filtered.sort((a, b) => b.score - a.score);
  } else if (sortBy === "TENDENCIA") {
    filtered.sort((a, b) => (b.ret_3m || -999) - (a.ret_3m || -999));
  } else if (sortBy === "VALOR") {
    filtered.sort((a, b) => (a.drawdown_2y || 0) - (b.drawdown_2y || 0));
  } else if (sortBy === "VOLUME") {
    filtered.sort((a, b) => (b.vol_ratio || 0) - (a.vol_ratio || 0));
  } else if (sortBy === "PRECO_ASC") {
    filtered.sort((a, b) => a.preco_atual - b.preco_atual);
  }

  renderTable(filtered);
}

async function loadData() {
  try {
    const resp = await fetch("data/dados.json");
    if (!resp.ok) throw new Error("Arquivo data/dados.json ainda não foi gerado.");
    const data = await resp.json();

    allAssets = (data.ativos || []).map(a => ({ ...a, score: calcScore(a) }));

    document.getElementById("kpi-total").textContent = data.total_ativos || allAssets.length;
    document.getElementById("kpi-picos").textContent = allAssets.filter(a => a.status === "PRIMEIRO PICO").length;
    document.getElementById("kpi-paises").textContent = (data.paises || []).length;

    document.getElementById("meta-info").textContent =
      `Atualizado em: ${data.atualizado_em} | ${data.total_ativos} ativos mapeados`;

    populateCountries(data.paises || []);
    applyFilters();
  } catch (err) {
    document.getElementById("meta-info").textContent = "Aguardando primeira execução do scanner";
    document.getElementById("assets-tbody").innerHTML =
      `<tr><td colspan="8" class="empty">${err.message}</td></tr>`;
  }
}

document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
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
      if (sel.value === "TODOS" && sel.options.length > 1) {
        sel.selectedIndex = 1;
      }
      sel.focus();
    }

    selectedAsset = null;
    applyFilters();
  });
});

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

async function loadFXRates() {
  try {
    const resp = await fetch("https://economia.awesomeapi.com.br/last/USD-BRL,EUR-BRL");
    const data = await resp.json();

    if (data.USDBRL) {
      const bid = parseFloat(data.USDBRL.bid).toFixed(2);
      const pct = parseFloat(data.USDBRL.pctChange);
      document.getElementById("usd-price").textContent = `R$ ${bid}`;
      const elVar = document.getElementById("usd-var");
      elVar.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
      elVar.className = `fx-var ${pct >= 0 ? "pos" : "neg"}`;
    }

    if (data.EURBRL) {
      const bid = parseFloat(data.EURBRL.bid).toFixed(2);
      const pct = parseFloat(data.EURBRL.pctChange);
      document.getElementById("eur-price").textContent = `R$ ${bid}`;
      const elVar = document.getElementById("eur-var");
      elVar.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
      elVar.className = `fx-var ${pct >= 0 ? "pos" : "neg"}`;
    }
  } catch (e) {
    console.warn("Falha ao carregar câmbio USD/EUR:", e);
  }
}

loadData();
loadFXRates();
setInterval(loadFXRates, 30000);
