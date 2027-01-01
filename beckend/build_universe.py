import json
import os
import io
import requests
import pandas as pd

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TICKERS_PATH = os.path.join(BASE_DIR, "beckend", "tickers.json")

HEADERS = {"User-Agent": "Mozilla/5.0"}


def fetch_us_and_global_adrs():
    """Puxa automaticamente TODAS as ações e ADRs da Nasdaq, NYSE e Amex."""
    ativos = []
    urls = [
        "https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt",
        "https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt"
    ]

    for url in urls:
        try:
            resp = requests.get(url, headers=HEADERS, timeout=20)
            lines = resp.text.strip().splitlines()[:-1]  # Remove rodapé
            df = pd.read_csv(io.StringIO("\n".join(lines)), sep="|")

            symbol_col = "Symbol" if "Symbol" in df.columns else "ACT Symbol"
            name_col = "Security Name"

            for _, row in df.iterrows():
                ticker = str(row.get(symbol_col, "")).strip()
                nome = str(row.get(name_col, "")).strip()
                etf = str(row.get("ETF", "N")).strip()
                test = str(row.get("Test Issue", "N")).strip()

                if not ticker or etf == "Y" or test == "Y":
                    continue
                if any(c in ticker for c in ["$", "^", "."]):
                    continue
                if len(ticker) > 5:
                    continue

                ativos.append({
                    "ticker": ticker,
                    "nome": nome[:60],
                    "bolsa": "NYSE/NASDAQ",
                    "corretora": "Inter/Nubank",
                    "pais": "Global / EUA (ADR)",
                    "regiao": "Global"
                })
        except Exception as e:
            print(f"[AVISO] Falha ao baixar {url}: {e}")

    return ativos


def fetch_b3_all():
    """Puxa automaticamente TODAS as ações listadas na B3 via API pública."""
    ativos = []
    try:
        url = "https://brapi.dev/api/quote/list"
        resp = requests.get(url, headers=HEADERS, timeout=20)
        data = resp.json()
        for item in data.get("stocks", []):
            ticker = str(item.get("stock", "")).strip()
            nome = str(item.get("name", ticker)).strip()
            if not ticker or ticker.endswith("F"):  # Ignora mercado fracionário
                continue
            ativos.append({
                "ticker": f"{ticker}.SA",
                "nome": nome[:60],
                "bolsa": "B3",
                "corretora": "Inter/Nubank",
                "pais": "Brasil",
                "regiao": "América Latina"
            })
    except Exception as e:
        print(f"[AVISO] Falha ao baixar lista da B3: {e}")

    return ativos


def main():
    print("Construindo universo global 100% automático...")
    us_global = fetch_us_and_global_adrs()
    b3_all = fetch_b3_all()

    mapa = {item["ticker"]: item for item in us_global}
    for item in b3_all:
        mapa[item["ticker"]] = item

    lista_final = list(mapa.values())
    os.makedirs(os.path.dirname(TICKERS_PATH), exist_ok=True)

    with open(TICKERS_PATH, "w", encoding="utf-8") as f:
        json.dump(lista_final, f, ensure_ascii=False, indent=2)

    print(f"Universo gerado com {len(lista_final)} ativos globais em {TICKERS_PATH}")


if __name__ == "__main__":
    main()
