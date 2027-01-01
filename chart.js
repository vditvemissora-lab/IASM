let chartInstance = null;
let priceSeries = null;
let volumeSeries = null;
let currentHistory = [];

function initChart() {
  const container = document.getElementById("chart-container");
  if (!container || chartInstance) return;

  chartInstance = LightweightCharts.createChart(container, {
    width: container.clientWidth,
    height: 340,
    layout: {
      background: { color: "#131a26" },
      textColor: "#8b9bb4"
    },
    grid: {
      vertLines: { color: "#1e293b" },
      horzLines: { color: "#1e293b" }
    },
    rightPriceScale: { borderColor: "#233044" },
    timeScale: { borderColor: "#233044" }
  });

  priceSeries = chartInstance.addAreaSeries({
    lineColor: "#3b82f6",
    topColor: "rgba(59, 130, 246, 0.35)",
    bottomColor: "rgba(59, 130, 246, 0.02)",
    lineWidth: 2
  });

  volumeSeries = chartInstance.addHistogramSeries({
    priceFormat: { type: "volume" },
    priceScaleId: ""
  });

  volumeSeries.priceScale().applyOptions({
    scaleMargins: { top: 0.8, bottom: 0 }
  });

  window.addEventListener("resize", () => {
    if (chartInstance && container) {
      chartInstance.applyOptions({ width: container.clientWidth });
    }
  });
}

function sliceByPeriod(history, period) {
  if (!history || history.length === 0) return [];
  const mapDays = { "3M": 63, "5M": 105, "1A": 252, "2A": history.length };
  const count = mapDays[period] || history.length;
  return history.slice(-count);
}

function renderAssetChart(asset, period = "2A") {
  initChart();
  currentHistory = asset.historico || [];
  const sliced = sliceByPeriod(currentHistory, period);

  priceSeries.setData(sliced.map(d => ({ time: d.time, value: d.value })));
  volumeSeries.setData(
    sliced.map(d => ({
      time: d.time,
      value: d.volume,
      color: "rgba(139, 155, 180, 0.3)"
    }))
  );

  chartInstance.timeScale().fitContent();
}
