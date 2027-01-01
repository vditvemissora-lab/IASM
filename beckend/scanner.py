import json
import os
from datetime import datetime
import pandas as pd
import yfinance as yf

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TICKERS_PATH = os.path.join(BASE_DIR, "beckend", "tickers.json")
OUTPUT_PATH = os.path.join(BASE_DIR, "data", "dados.json")

BATCH_SIZE = 100
MAX_ATIVOS_VARREDURA = None  # None = varre todos os ativos do tickers.json


def calc_return(series, days):
    if len(series) <= days:
        return None
    past_price = float(series.iloc[-days - 1])
    curr_price = float(series.iloc[-1])
    if past_price == 0:
        return None
    return round(((curr_price - past_price) / past_price) * 100, 2)


def classify_status(ret_3m, drawdown_2y, curr_price, ma20, ma50, vol_ratio):
    if drawdown_2y is not None and drawdown_2y <= -25:
        if curr_price > ma20 and (ma20 >= ma50 or (ret_3m is not None and ret_3m > 5)):
            if vol_ratio >= 1.15:
                return "PRIMEIRO PICO"
            return "LATERAL"
        if ret_3m is not None and -8 <= ret_3m <= 5:
            return "LATERAL"
    return "CAINDO"


def enrich_country_and_sector(ticker, fallback_pais):
    """Busca o país real e o setor da empresa apenas para os candidatos aprovados."""
    try:
        info = yf.Ticker(ticker).info
        pais = info.get("country") or fallback_pais
        setor = info.get("sector") or "Geral"
        return pais, setor
    except Exception:
        return fallback_pais, "Geral"


def process_single_df(df_ticker, meta):
    close = df_ticker["Close"].dropna()
    if len(close) < 65:
        return None

    volume = df_ticker["Volume"].fillna(0)
    curr_price = round(float(close.iloc[-1]), 2)
    if curr_price <= 0:
        return None

    high_2y = float(close.max())
    drawdown_2y = round(((curr_price - high_2y) / high_2y) * 100, 2)

    # Só mantém empresas que caíram pelo menos 25% do topo dos últimos 2 anos
    if drawdown_2y > -25:
        return None

    ret_3m = calc_return(close, 63)
    ret_5m = calc_return(close, 105)
    ret_1y = calc_return(close, 252)
    ret_2y = round(((curr_price - float(close.iloc[0])) / float(close.iloc[0])) * 100, 2)

    ma20 = float(close.rolling(20).mean().iloc[-1])
    ma50 = float(close.rolling(50).mean().iloc[-1]) if len(close) >= 50 else ma20

    vol_avg_20 = float(volume.rolling(20).mean().iloc[-1])
    vol_curr = float(volume.iloc[-1])
    vol_ratio = round(vol_curr / vol_avg_20, 2) if vol_avg_20 > 0 else 1.0

    status = classify_status(ret_3m, drawdown_2y, curr_price, ma20, ma50, vol_ratio)
    pais_real, setor_real = enrich_country_and_sector(meta["ticker"], meta["pais"])

    historico = []
    for idx, row in df_ticker.iterrows():
        if pd.isna(row["Close"]):
            continue
        historico.append({
            "time": idx.strftime("%Y-%m-%d"),
            "value": round(float(row["Close"]), 2),
            "volume": int(row["Volume"]) if not pd.isna(row["Volume"]) else 0
        })

    return {
        "ticker": meta["ticker"],
        "nome": meta["nome"],
        "bolsa": meta["bolsa"],
        "corretora": meta["corretora"],
        "pais": pais_real,
        "regiao": meta["regiao"],
        "categoria": setor_real,
        "preco_atual": curr_price,
        "drawdown_2y": drawdown_2y,
        "ret_3m": ret_3m,
        "ret_5m": ret_5m,
        "ret_1y": ret_1y,
        "ret_2y": ret_2y,
        "vol_ratio": vol_ratio,
        "ma20": round(ma20, 2),
        "ma50": round(ma50, 2),
        "status": status,
        "historico": historico
    }


def main():
    with open(TICKERS_PATH, "r", encoding="utf-8") as f:
        ativos = json.load(f)

    if MAX_ATIVOS_VARREDURA:
        ativos = ativos[-MAX_ATIVOS_VARREDURA:]

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    resultados = []
    mapa_meta = {a["ticker"]: a for a in ativos}
    tickers_list = [a["ticker"] for a in ativos]

    print(f"Varrendo {len(tickers_list)} ativos globais em lotes de {BATCH_SIZE}...")

    for i in range(0, len(tickers_list), BATCH_SIZE):
        lote = tickers_list[i:i + BATCH_SIZE]
        print(f"Lote {i // BATCH_SIZE + 1}: analisando {len(lote)} tickers...")
        try:
            data = yf.download(
                lote,
                period="2y",
                interval="1d",
                group_by="ticker",
                threads=True,
                progress=False
            )
            if data.empty:
                continue

            for t in lote:
                try:
                    df_t = data[t] if len(lote) > 1 else data
                    res = process_single_df(df_t, mapa_meta[t])
                    if res:
                        resultados.append(res)
                except Exception:
                    continue
        except Exception as e:
            print(f"[ERRO LOTE] {e}")

    ordem_status = {"PRIMEIRO PICO": 0, "LATERAL": 1, "CAINDO": 2}
    resultados.sort(key=lambda x: (ordem_status.get(x["status"], 3), -(x["ret_3m"] or -999)))

    paises_unicos = sorted(list({r["pais"] for r in resultados if r.get("pais")}))

    payload = {
        "atualizado_em": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "total_ativos": len(resultados),
        "paises": paises_unicos,
        "ativos": resultados
    }

    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"Concluído! {len(resultados)} ativos mapeados em {len(paises_unicos)} países -> {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
