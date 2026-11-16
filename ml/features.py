"""Mesmo contrato de atributos no treino e na inferência (sem dados pessoais)."""
import math
import unicodedata

FEATURES = ["afinidade", "gratuito", "duracao_fracao", "grupo", "dias", "distancia_origem"]
VERSION = 1


def categoria(texto):
    texto = "".join(c for c in unicodedata.normalize("NFD", texto.lower()) if unicodedata.category(c) != "Mn").strip()
    if texto.startswith("histor"):
        return "historico"
    if texto.startswith("cultur"):
        return "cultural"
    return texto


def atributos(ponto, pedido):
    interesses = {categoria(c) for c in pedido["interesses"]}
    categorias = {categoria(c) for c in ponto.get("categorias", [])}
    afinidade = len(interesses & categorias) / len(interesses) if interesses else 0.5
    inicio = sum(int(x) * m for x, m in zip(pedido["horaInicio"].split(":"), [60, 1]))
    fim = sum(int(x) * m for x, m in zip(pedido["horaFim"].split(":"), [60, 1]))
    duracao = (ponto.get("tempoVisitaMinutos") or 60) * (1 + min(0.5, (pedido["pessoas"] - 1) * 0.025))
    distancia = 0
    origem = pedido.get("origem")
    if origem:
        lat1, lat2 = math.radians(origem["latitude"]), math.radians(ponto["latitude"])
        delta = math.radians(ponto["longitude"] - origem["longitude"])
        hav = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(delta/2)**2
        distancia = 6371 * 2 * math.asin(math.sqrt(min(1, hav)))
    return [afinidade, int(ponto.get("gratuito", False)), min(1, duracao / (fim-inicio)), min(1, pedido["pessoas"]/100), pedido["dias"]/14, min(1, distancia/50)]
