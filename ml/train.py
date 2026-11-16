"""Treino supervisionado de recomendação. CSV real opcional: --csv caminho.

Sem CSV, rótulos sintéticos representam uma política inicial de preferência,
não comportamento observado de turistas. Métricas medem só essa simulação.
"""
import argparse
import csv
import json
from pathlib import Path
import random
import platform
from datetime import datetime, timezone

import joblib
import sklearn
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from features import FEATURES, VERSION

ROOT = Path(__file__).resolve().parent


def treinar(csv_path=None):
    if csv_path:
        with open(csv_path, encoding="utf-8-sig", newline="") as arquivo:
            rows = list(csv.DictReader(arquivo))
        if len(rows) < 100:
            raise ValueError("Forneça pelo menos 100 avaliações para treino/validação.")
        x = [[float(row[f]) for f in FEATURES] for row in rows]
        y = [float(row["avaliacao"]) for row in rows]
        if any(not 0 <= value <= 1 for row in x for value in row) or any(not 0 <= value <= 5 for value in y):
            raise ValueError("Atributos devem estar entre 0 e 1 e avaliação entre 0 e 5.")
        fonte = "avaliacoes_csv"
    else:
        rng = random.Random(42)
        x, y = [], []
        for _ in range(6000):
            afinidade, gratuito, duracao, grupo, dias, distancia = [rng.random(), rng.randint(0, 1), rng.random(), rng.random(), rng.random(), rng.random()]
            row = [afinidade, gratuito, duracao, grupo, dias, distancia]
            nota = 1.5 + 3 * afinidade + 0.25 * gratuito - 0.8 * duracao - 0.3 * grupo * duracao - 0.7 * distancia * (1-dias/2) + rng.gauss(0, 0.10)
            x.append(row)
            y.append(max(0, min(5, nota)))
        fonte = "sintetica_politica_inicial"
    train_x, test_x, train_y, test_y = train_test_split(x, y, test_size=0.2, random_state=42)
    model = RandomForestRegressor(n_estimators=80, max_depth=12, min_samples_leaf=4, random_state=42, n_jobs=1)
    model.fit(train_x, train_y)
    previsoes = model.predict(test_x)
    metadata = {"versao": VERSION, "modelo": "RandomForestRegressor", "treinadoEm": datetime.now(timezone.utc).isoformat(), "origemTreinamento": fonte, "atributos": FEATURES,
                "amostrasTreino": len(train_x), "amostrasTeste": len(test_x), "mae": mean_absolute_error(test_y, previsoes),
                "r2": r2_score(test_y, previsoes), "python": platform.python_version(), "scikitLearn": sklearn.__version__,
                "limitacao": "Métricas sintéticas não comprovam qualidade com usuários reais." if not csv_path else "Validar com dados novos antes de uso em produção."}
    pasta = ROOT / "artifacts"
    pasta.mkdir(exist_ok=True)
    temporario = pasta / "recommender.tmp"
    joblib.dump({"model": model, "metadata": metadata}, temporario, compress=3)
    temporario.replace(pasta / "recommender.joblib")
    (pasta / "metrics.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(metadata, ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv")
    treinar(parser.parse_args().csv)
