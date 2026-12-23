"""Capa de lógica: reglas de negocio."""
import math
from datetime import datetime, timedelta, timezone
from db import ejecutar

VELOCIDAD = 5  # m/s

def ahora():
    return datetime.now(timezone(timedelta(hours=-4)))  # RNF-14

def metros(a, b):
    x = (b["longitud"] - a["longitud"]) * 111320 * math.cos(math.radians(a["latitud"]))
    return math.hypot(x, (b["latitud"] - a["latitud"]) * 110540)

def paradas_de(ruta_id):
    return ejecutar("SELECT p.*, rp.orden FROM ruta_parada rp JOIN parada p ON p.id=rp.parada_id "
                    "WHERE ruta_id=? ORDER BY orden", (ruta_id,))

def recorrido(linea_id):
    """Recorrido completo de una línea: une sus tramos sin repetir la parada de cambio."""
    paradas = []
    for r in ejecutar("SELECT id FROM ruta WHERE linea_id=? ORDER BY id", (linea_id,)):
        for p in paradas_de(r["id"]):
            if not paradas or paradas[-1]["id"] != p["id"]:
                paradas.append(p)
    return paradas

def tarifa(linea_id, estudiante, hora):
    """RN-01 a RN-03."""
    tipo = "estudiante" if estudiante else "nocturna" if hora >= "22:30" else "normal"
    return ejecutar("SELECT monto FROM tarifa WHERE linea_id=? AND tipo=?", (linea_id, tipo))[0]["monto"]

def abierta(linea_id, hora):
    return any(h["hora_inicio"] <= hora <= h["hora_fin"]
               for h in ejecutar("SELECT * FROM horario WHERE linea_id=?", (linea_id,)))

def micros(ruta_id, parada_id, hora):
    """Micros activos (RN-06) y minutos hasta la parada (RF-17)."""
    linea = ejecutar("SELECT linea_id FROM ruta WHERE id=?", (ruta_id,))[0]["linea_id"]
    paradas = recorrido(linea)
    if not abierta(linea, hora):
        return []
    destino = next((i for i, p in enumerate(paradas) if p["id"] == parada_id), 0)
    lista = ejecutar("SELECT id,placa,latitud,longitud FROM micro WHERE linea_id=? AND activo=1 AND latitud IS NOT NULL", (linea,))
    for m in lista:
        # tramo más cercano al micro: el que menos desvío produce
        i = min(range(len(paradas) - 1), key=lambda k: metros(paradas[k], m) + metros(m, paradas[k + 1]) - metros(paradas[k], paradas[k + 1]))
        if metros(m, paradas[destino]) < 30:
            m["minutos"] = 0
        elif destino <= i:
            # ya pasó: termina el recorrido y vuelve a empezar desde la primera parada
            d = metros(m, paradas[i + 1]) + sum(metros(paradas[k], paradas[k + 1]) for k in range(i + 1, len(paradas) - 1))
            d += sum(metros(paradas[k], paradas[k + 1]) for k in range(destino))
            m["minutos"] = math.ceil(d / VELOCIDAD / 60)
        else:
            d = metros(m, paradas[i + 1]) + sum(metros(paradas[k], paradas[k + 1]) for k in range(i + 1, destino))
            m["minutos"] = math.ceil(d / VELOCIDAD / 60)
    return lista

def buscar(origen, destino, estudiante, hora, activas=None):
    """RF-18 y RF-21: líneas directas y opciones con un trasbordo (RN-08, RN-09).
    activas: líneas con micros circulando; si se indica, solo se sugieren esas."""
    if origen == destino:
        return []
    rutas = [(r, paradas_de(r["id"])) for r in ejecutar("SELECT * FROM ruta ORDER BY id")
             if abierta(r["linea_id"], hora) and (activas is None or r["linea_id"] in activas)]
    pos = lambda ps, pid: next((i for i, p in enumerate(ps) if p["id"] == pid), None)

    def tramo(r, ps, i, j):
        return {"ruta_id": r["id"], "linea": r["nombre"], "subir": ps[i]["nombre"], "subida_id": ps[i]["id"],
                "bajar": ps[j]["nombre"], "bajada_id": ps[j]["id"], "monto": tarifa(r["linea_id"], estudiante, hora)}

    directas, lineas_directas, cambios = [], set(), []
    for r, ps in rutas:
        i, j = pos(ps, origen), pos(ps, destino)
        if i is not None and j is not None and i < j:
            directas.append({"tramos": [tramo(r, ps, i, j)], "caminar": 0})
            lineas_directas.add(r["linea_id"])
    for a, pa in rutas:
        i = pos(pa, origen)
        if i is None:
            continue
        for b, pb in rutas:
            j = pos(pb, destino)
            if j is None or a["id"] == b["id"]:
                continue
            misma = a["linea_id"] == b["linea_id"]
            # si ya hay viaje directo no se propone cambiar de línea
            if (a["linea_id"] in lineas_directas) if misma else directas:
                continue
            puntos = [(metros(pa[x], pb[y]), -x, y) for x in range(i + 1, len(pa)) for y in range(j)]
            puntos = [p for p in puntos if p[0] <= 300]
            if not puntos:
                continue
            d, x, y = min(puntos)  # menor caminata y, a igualdad, seguir lo más lejos posible
            tramos = [tramo(a, pa, i, -x), tramo(b, pb, y, j)]
            if misma:
                tramos[1]["monto"] = 0  # trasbordo en la misma línea: no se cobra de nuevo
            cambios.append({"tramos": tramos, "caminar": round(d)})
    res = directas + cambios
    for v in res:
        v["total"] = sum(t["monto"] for t in v["tramos"])  # RN-10
    return sorted(res, key=lambda v: (v["total"], len(v["tramos"]), v["caminar"]))
