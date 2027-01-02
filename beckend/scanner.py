import json
import os
import time
from datetime import datetime
import pandas as pd
import yfinance as yf

# ==========================================
# CONFIGURAÇÕES DE PERFORMANCE
# ==========================================
OUTPUT_PATH = "data/dados.json"
PERIOD = "2y"
INTERVAL = "1d"
BATCH_SIZE = 200          # Lotes maiores = muito mais rápido
MAX_ATIVOS_VARREDURA = 600 # Limite seguro para rodar em 2-3 min no GitHub Actions
MIN_DRAWDOWN_PCT = -20.0   # Filtra ativos que caíram pelo menos 20% do topo de 2 anos
MAX_ENRICH_INFO = 80       # Máximo de consultas individuais .info (evita rate limit)

# Universo base de alta liquidez (EUA, Globais/ADRs e B3)
TICKERS_BASE = [
    # --- B3 (Brasil - Inter/Nubank) ---
    "PETR4.SA", "VALE3.SA", "ITUB4.SA", "BBDC4.SA", "BBAS3.SA", "WEGE3.SA",
    "ABEV3.SA", "RENT3.SA", "MGLU3.SA", "LREN3.SA", "SUZB3.SA", "GGBR4.SA",
    "JBSS3.SA", "PRIO3.SA", "RADL3.SA", "EQTL3.SA", "B3SA3.SA", "HAPV3.SA",
    "CSAN3.SA", "VIVT3.SA", "SBSP3.SA", "TOTS3.SA", "EMBR3.SA", "KLBN11.SA",
    "TAEE11.SA", "CMIG4.SA", "CPLE6.SA", "GOAU4.SA", "ELET3.SA", "HYPE3.SA",
    "USIM5.SA", "CSNA3.SA", "MRFG3.SA", "BRFS3.SA", "ASAI3.SA", "NTCO3.SA",
    "COGN3.SA", "CVCB3.SA", "AZUL4.SA", "GOLL4.SA", "IRBR3.SA", "BPAC11.SA",
    "SANB11.SA", "BBSE3.SA", "CXSE3.SA", "PSSA3.SA", "RDOR3.SA", "FLRY3.SA",

    # --- EUA & Globais / ADRs (IBKR / Global) ---
    "AAPL", "MSFT", "GOOGL", "AMZN", "META", "NVDA", "TSLA", "AMD", "INTC",
    "PYPL", "NFLX", "DIS", "BA", "NKE", "SBUX", "PFE", "JNJ", "MRNA", "ABBV",
    "CVX", "XOM", "OXY", "WMT", "TGT", "HD", "LOW", "MCD", "KO", "PEP",
    "JPM", "BAC", "C", "WFC", "GS", "MS", "V", "MA", "BLK", "SCHW",
    "CRM", "ADBE", "ORCL", "CSCO", "IBM", "QCOM", "AVGO", "MU", "TXN", "UBER",
    "LYFT", "ABNB", "SHOP", "SQ", "COIN", "HOOD", "PLTR", "SNOW", "NET", "CRWD",
    "BABA", "JD", "PDD", "BIDU", "NIO", "XPEV", "LI", "TSM", "ASML", "SAP",
    "NVO", "AZN", "SHEL", "BP", "TTE", "RIO", "BHP", "VALE", "PBR", "ITUB",
    "BBD", "NU", "MELI", "STNE", "PAGS", "XP", "EWZ", "FXI", "EEM", "VOO",
    "SPY", "QQQ", "IWM", "TLT", "GLD", "SLV", "ARKK", "RIVN", "LCID", "F", "GM",
    "DAL", "UAL", "AAL", "CCL", "RCL", "LVS", "WYNN", "MGM", "PARA", "WBD",
    "ZM", "DOCU", "ROKU", "SPOT", "SNAP", "PINS", "SOFI", "AFRM", "UPST", "ENPH",
    "SEDG", "FSLR", "NEE", "DUK", "VZ", "T", "TMUS", "CMCSA", "SONY", "TM"
]


def safe_pct(new_val, old_val):
    if old_val is None or old_val == 0 or pd.isna(old_val) or pd.isna(new_val):
        return None
    return round(float((new_val / old_val - 1.0) * 100.0), 2)


def classify_status(preco, ma20, ma50, vol_ratio):
    if preco > ma20 and (ma20 >= ma50 or vol_ratio >= 1.15):
        return "PRIMEIRO PICO"
    elif preco >= ma20 * 0.96:
        return "LATERAL"
    return "CAINDO"


def analyze_dataframe(ticker, df):
    try:
        if df is None or df.empty or len(df) < 60:
            return None

        close = df["Close"].dropna()
        volume = df["Volume"].fillna(0)
        if len(close) < 60:
            return None

        preco_atual = float(close.iloc[-1])
        topo_2y = float(close.max())
        drawdown_2y = safe_pct(preco_atual, topo_2y)

        if drawdown_2y is None or drawdown_2y > MIN_DRAWDOWN_PCT:
            return None

        ma20 = float(close.rolling(20).mean().iloc[-1])
        ma50 = float(close.rolling(50).mean().iloc[-1])

        vol_atual = float(volume.iloc[-5:].mean()) if len(volume) >= 5 else float(volume.iloc[-1])
        vol_media = float(volume.rolling(20).mean().iloc[-1]) if len(volume) >= 20 else 1.0
        vol_ratio = round(vol_atual / vol_media, 2) if vol_media > 0 else 1.0

        ret_3m = safe_pct(preco_atual, close.iloc[-63]) if len(close) >= 63 else None
        ret_5m = safe_pct(preco_atual, close.iloc[-105]) if len(close) >= 105 else None
        ret_1y = safe_pct(preco_atual, close.iloc[-252]) if len(close) >= 252 else None
        ret_2y = safe_pct(preco_atual, close.iloc[0])

        status = classify_status(preco_atual, ma20, ma50, vol_ratio)

        # Histórico reduzido (últimos 252 pregões) para manter o JSON leve e rápido no site
        hist_df = pd.DataFrame({"Close": close, "Volume": volume}).tail(252)
        historico = [
            {
                "time": idx.strftime("%Y-%m-%d"),
                "value": round(float(row["Close"]), 2),
                "volume": int(row["Volume"]) if not pd.isna(row["Volume"]) else 0,
            }
            for idx, row in hist_df.iterrows()
        ]

        is_br = ticker.endswith(".SA")
        return {
            "ticker": ticker,
            "nome": ticker.replace(".SA", ""),
            "pais": "Brasil" if is_br else "EUA / Global",
            "categoria": "Ação",
            "bolsa": "B3" if is_br else "NYSE/NASDAQ",
            "corretora": "Inter/Nubank" if is_br else "IBKR / Global",
            "preco_atual": round(preco_atual, 2),
            "ma20": round(ma20, 2),
            "ma50": round(ma50, 2),
            "vol_ratio": vol_ratio,
            "drawdown_2y": drawdown_2y,
            "ret_3m": ret_3m,
            "ret_5m": ret_5m,
            "ret_1y": ret_1y,
            "ret_2y": ret_2y,
            "status": status,
            "historico": historico,
        }
    except Exception:
        return None


def enrich_country_and_sector(ativos):
    """Consulta .info apenas para os ativos PRIMEIRO PICO (limite seguro)."""
    picos = [a for a in ativos if a["status"] == "PRIMEIRO PICO"][:MAX_ENRICH_INFO]
    print(f"Enriquecendo {len(picos)} ativos PRIMEIRO PICO...")

    for asset in picos:
        t = asset["ticker"]
        try:
            info = yf.Ticker(t).info or {}
            if info.get("shortName"):
                asset["nome"] = info["shortName"]
            if info.get("country") and not t.endswith(".SA"):
                asset["pais"] = info["country"]
            if info.get("sector"):
                asset["categoria"] = info["sector"]
            time.sleep(0.05)  # Pequena pausa para evitar bloqueio
        except Exception:
            continue


def main():
    start = time.time()
    tickers = list(dict.fromkeys(TICKERS_BASE))
    if MAX_ATIVOS_VARREDURA:
        tickers = tickers[:MAX_ATIVOS_VARREDURA]

    print(f"Iniciando varredura otimizada de {len(tickers)} ativos...")
    ativos = []

    for i in range(0, len(tickers), BATCH_SIZE):
        batch = tickers[i : i + BATCH_SIZE]
        lote_num = (i // BATCH_SIZE) + 1
        print(f"Lote {lote_num}: baixando {len(batch)} tickers...")

        try:
            data = yf.download(
                tickers=batch,
                period=PERIOD,
                interval=INTERVAL,
                group_by="ticker",
                threads=True,
                progress=False,
                auto_adjust=True,
            )
        except Exception as e:
            print(f"Erro no lote {lote_num}: {e}")
            continue

        for ticker in batch:
            try:
                if len(batch) == 1:
                    df = data
                elif isinstance(data.columns, pd.MultiIndex) and ticker in data.columns.get_level_values(0):
                    df = data[ticker]
                else:
                    continue

                item = analyze_dataframe(ticker, df)
                if item:
                    ativos.append(item)
            except Exception:
                continue

    enrich_country_and_sector(ativos)

    # Ordena priorizando PRIMEIRO PICO e maior queda
    ativos.sort(key=lambda x: (0 if x["status"] == "PRIMEIRO PICO" else 1, x["drawdown_2y"]))

    paises = sorted(list({a["pais"] for a in ativos}))
    payload = {
        "atualizado_em": datetime.now().strftime("%d/%m/%Y %H:%M"),
        "total_ativos": len(ativos),
        "paises": paises,
        "ativos": ativos,
    }

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)

    elapsed = round(time.time() - start, 1)
    print(f"Concluído em {elapsed}s! {len(ativos)} ativos salvos em {OUTPUT_PATH}.")


if __name__ == "__main__":
    main()
