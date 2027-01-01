let allAssets = [];
let selectedAsset = null;
let currentPeriod = "2A";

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

function populateCountries(paises) {
  const select = document.getElementById("filter-pais");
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
    <div class="metric-box"><span>3 Meses</span><strong>${formatPct(asset.ret_3m)}</strong></div>
    <div class="metric-box"><span>5 Meses</span><strong>${formatPct(asset.ret_5m)}</strong></div>
    <div class="metric-box"><span>1 Ano</span><strong>${formatPct(asset.ret_1y)}</strong></div>
    <div class="metric-box"><span>2 Anos</span><strong>${formatPct(asset.ret_2y)}</strong></div>
    <div class="metric-box"><span>Queda do topo (2A)</span><strong>${formatPct(asset.drawdown_2y)}</strong></div>
    <div class="metric-box"><span>Volume vs Média</span><strong>${asset.vol_ratio}x</strong></div>
    <div class="metric-box"><span>Bolsa</span><strong>${asset.bolsa}</strong></div>
    <div class="metric-box"><span>Corretora</span><strong>${asset.corretora}</strong></div>
  `;
}

function selectAsset(asset, trElement) {
  selectedAsset = asset;
  document.querySelectorAll("#assets-tbody tr").forEach(r => r.classList.remove("selected"));
  if (trElement) trElement.classList.add("selected");

  document.getElementById("chart-title").textContent = `${asset.ticker} — ${asset.nome}`;
  document.getElementById("chart-subtitle").textContent = `${asset.pais} | ${asset.categoria} | Status: ${asset.status}`;
  renderMetrics(asset);
  renderAssetChart(asset, currentPeriod);
}

function renderTable(list) {
  const tbody = document.getElementById("assets-tbody");
  tbody.innerHTML = "";

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">Nenhum ativo encontrado para esses filtros.</td></tr>`;
    return;
  }

  list.forEach((asset, idx) => {
    const tr = document.createElement("tr");
    const ret3mClass = (asset.ret_3m || 0) >= 0 ? "pos" : "neg";
    tr.innerHTML = `
      <td><strong>${asset.ticker}</strong></td>
      <td>${asset.pais}</td>
      <td>${asset.preco_atual.toFixed(2)}</td>
      <td class="neg">${formatPct(asset.drawdown_2y)}</td>
      <td class="${ret3mClass}">${formatPct(asset.ret_3m)}</td>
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
  const corretora = document.getElementById("filter-corretora").value;
  const status = document.getElementById("filter-status").value;

  const filtered = allAssets.filter(a => {
    const matchQ = a.ticker.toLowerCase().includes(q) || a.nome.toLowerCase().includes(q);
    const matchPais = pais === "TODOS" || a.pais === pais;
    const matchCorr = corretora === "TODOS" || a.corretora === corretora;
    const matchStatus = status === "TODOS" || a.status === status;
    return matchQ && matchPais && matchCorr && matchStatus;
  });

  renderTable(filtered);
}

async function loadData() {
  try {
    const resp = await fetch("data/dados.json");
    if (!resp.ok) throw new Error("Arquivo data/dados.json ainda não foi gerado.");
    const data = await resp.json();

    allAssets = data.ativos || [];
    document.getElementById("meta-info").textContent =
      `Atualizado em: ${data.atualizado_em} | ${data.total_ativos} ativos mapeados`;

    populateCountries(data.paises || []);
    renderTable(allAssets);
  } catch (err) {
    document.getElementById("meta-info").textContent = "Aguardando primeira execução do scanner";
    document.getElementById("assets-tbody").innerHTML =
      `<tr><td colspan="6" class="empty">${err.message}</td></tr>`;
  }
}

document.getElementById("search-input").addEventListener("input", applyFilters);
document.getElementById("filter-pais").addEventListener("change", applyFilters);
document.getElementById("filter-corretora").addEventListener("change", applyFilters);
document.getElementById("filter-status").addEventListener("change", applyFilters);

document.querySelectorAll(".period-buttons button").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".period-buttons button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentPeriod = btn.dataset.period;
    if (selectedAsset) renderAssetChart(selectedAsset, currentPeriod);
  });
});

loadData();
