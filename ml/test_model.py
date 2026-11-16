import unittest
import sys
from features import atributos
from predict import prever


class ModeloTest(unittest.TestCase):
    def setUp(self):
        self.pedido = {"interesses": ["histórico"], "horaInicio": "09:00", "horaFim": "18:00", "pessoas": 2, "dias": 2, "origem": None}
        self.ponto = {"id": "historico", "categorias": ["historico"], "gratuito": True, "tempoVisitaMinutos": 60, "latitude": -12.97, "longitude": -38.5}

    def test_normalizacao_e_grupo(self):
        pequeno = atributos(self.ponto, self.pedido)
        grande = atributos(self.ponto, {**self.pedido, "pessoas": 20})
        self.assertEqual(pequeno[0], 1)
        self.assertGreater(grande[2], pequeno[2])
        self.assertTrue(all(0 <= v <= 1 for v in grande))

    def test_modelo_treinado_prioriza_interesse(self):
        outro = {**self.ponto, "id": "praia", "categorias": ["praia"]}
        resultado = prever({"pontos": [self.ponto, outro], "parametros": self.pedido})
        self.assertGreater(resultado["scores"]["historico"], resultado["scores"]["praia"])
        self.assertEqual(resultado["modelo"]["modelo"], "RandomForestRegressor")
        self.assertGreater(resultado["modelo"]["amostrasTreino"], 0)
        self.assertTrue(all(0 <= s <= 5 for s in resultado["scores"].values()))

    def test_determinismo(self):
        payload = {"pontos": [self.ponto], "parametros": self.pedido}
        self.assertEqual(prever(payload), prever(payload))


if __name__ == "__main__":
    unittest.main(testRunner=unittest.TextTestRunner(stream=sys.stdout, verbosity=2))
