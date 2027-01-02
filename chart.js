let chartInstance = null;
let priceSeries = null;
let ma20Series = null;
let volumeSeries = null;
let currentHistory = [];
let volumeByTime = {};

function getChartColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    bg: styles.getPropertyValue("--chart-bg").trim() || "#121620",
    grid: styles.getPropertyValue("--chart-grid").trim() || "rgba(255,255,255,0.05)",
    text: styles.getPropertyValue("--chart-text").trim() || "#94a3b8",
    accent: styles.getPropertyValue("--accent").trim() || "#6366f1",
    border: styles.getPropertyValue("--border").trim() || "rgba(255,255,255,0.08)"
  };
}

function initChart() {
  const container = document.getElementById("chart-container");
  const tooltip = document.getElementById("chart-tooltip");
  if (!container || chartInstance) return;

  const c = getChartColors();

  chartInstance = LightweightCharts.createChart(container, {
    width: container.clientWidth,
    height: 300,
    layout: {
      background: { color: c.bg },
      textColor: c.text
    },
    grid: {
      vertLines: { color: c.grid },
      horzLines: { color: c.grid }
    },
    crosshair: {
      mode: LightweightCharts.CrosshairMode.Normal,
      vertLine: { color: c.accent, width: 1, style: LightweightCharts.LineStyle.Dashed, labelBackgroundColor: c.accent },
      horzLine: { color: c.accent, width: 1, style: LightweightCharts.LineStyle.Dashed, labelBackgroundColor: c.accent }
    },
    rightPriceScale: { borderColor: c.border },
    timeScale: { borderColor: c.border, timeVisible: true }
  });

  priceSeries = chartInstance.addAreaSeries({
    lineColor: c.accent,
    topColor: "rgba(99, 102, 241, 0.28)",
    bottomColor: "rgba(99, 102, 241, 0.01)",
    lineWidth: 2
  });

  ma20Series = chartInstance.addLineSeries({
    color: "#f59e0b",
    lineWidth: 1.5,
    priceLineVisible: false,
    lastValueVisible: false
  });

  volumeSeries = chartInstance.addHistogramSeries({
    priceFormat: { type: "volume" },
    priceScaleId: ""
  });

  volumeSeries.priceScale().applyOptions({
    scaleMargins: { top: 0.82, bottom: 0 }
  });

  chartInstance.subscribeCrosshairMove(param => {
    if (
      !param.point ||
      !param.time ||
      param.point.x < 0 ||
      param.point.x > container.clientWidth ||
      param.point.y < 0 ||
      param.point.y > container.clientHeight
    ) {
      tooltip.style.display = "none";
      return;
    }

    const priceData = param.seriesData.get(priceSeries);
    if (!priceData) {
      tooltip.style.display = "none";
      return;
    }

    const maData = param.seriesData.get(ma20Series);
    const vol = volumeByTime[param.time] || 0;

    tooltip.innerHTML = `
      <div class="tt-date">${formatDateBR(param.time)}</div>
      <div class="tt-price">${priceData.value.toFixed(2)}</div>
      ${maData ? `<div style="color:#f59e0b">MA20: ${maData.value.toFixed(2)}</div>` : ""}
      <div style="color:var(--text-muted)">Vol: ${vol.toLocaleString("pt-BR")}</div>
    `;

    tooltip.style.display = "block";
    const left = Math.min(param.point.x + 14, container.clientWidth - 150);
    const top = Math.max(param.point.y - 70, 10);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  });

  window.addEventListener("resize", () => {
    if (chartInstance && container) {
      chartInstance.applyOptions({ width: container.clientWidth });
    }
  });
}

function updateChartTheme() {
  if (!chartInstance) return;
  const c = getChartColors();
  chartInstance.applyOptions({
    layout: { background: { color: c.bg }, textColor: c.text },
    grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
    rightPriceScale: { borderColor: c.border },
    timeScale: { borderColor: c.border }
  });
  priceSeries.applyOptions({ lineColor: c.accent });
}

function formatDateBR(time) {
  if (typeof time === "string" && time.includes("-")) {
    const [y, m, d] = time.split("-");
    return `${d}/${m}/${y}`;
  }
  return String(time);
}

function calcMA(data, period = 20) {
  const result = [];
  for (let i = period - 1; i < data.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += data[j].value;
    result.push({ time: data[i].time, value: Number((sum / period).toFixed(2)) });
  }
  return result;
}

function sliceByPeriod(history, period) {
  if (!history || history.length === 0) return [];
  const mapDays = { "3M": 63, "5M": 105, "1A": 252, "2A": history.length };
  return history.slice(-(mapDays[period] || history.length));
}

function renderAssetChart(asset, period = "2A") {
  initChart();
  currentHistory = asset.historico || [];
  const sliced = sliceByPeriod(currentHistory, period);

  volumeByTime = {};
  sliced.forEach(d => { volumeByTime[d.time] = d.volume || 0; });

  priceSeries.setData(sliced.map(d => ({ time: d.time, value: d.value })));
  ma20Series.setData(calcMA(sliced, 20));
  volumeSeries.setData(
    sliced.map(d => ({
      time: d.time,
      value: d.volume,
      color: "rgba(148, 163, 184, 0.25)"
    }))
  );

  chartInstance.timeScale().fitContent();
}
