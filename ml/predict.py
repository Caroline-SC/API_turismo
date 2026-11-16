import json
from pathlib import Path
import sys

import joblib
from features import FEATURES, VERSION, atributos


def prever(payload):
    # Somente artefato local gerado por train.py; nunca carrega um modelo do request.
    bundle = joblib.load(Path(__file__).resolve().parent / "artifacts" / "recommender.joblib")
    if bundle["metadata"]["versao"] != VERSION or bundle["metadata"]["atributos"] != FEATURES:
        raise ValueError("Modelo incompatível. Execute novamente o treinamento.")
    pontos = payload["pontos"]
    scores = bundle["model"].predict([atributos(p, payload["parametros"]) for p in pontos]) if pontos else []
    return {"scores": {p["id"]: round(float(s), 6) for p, s in zip(pontos, scores)}, "modelo": bundle["metadata"]}


if __name__ == "__main__":
    try:
        print(json.dumps(prever(json.load(sys.stdin)), ensure_ascii=False, allow_nan=False))
    except Exception as exc:
        print(f"Falha na inferência: {type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
