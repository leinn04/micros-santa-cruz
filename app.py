"""Capa de presentación/API (Flask)."""
import os, secrets, sqlite3
from datetime import timedelta
from flask import Flask, jsonify, render_template, request, session
from itsdangerous import BadData, URLSafeTimedSerializer
from werkzeug.security import check_password_hash
import db, servicios as s
from db import ejecutar

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(16)
app.config.update(PERMANENT_SESSION_LIFETIME=timedelta(minutes=30), SESSION_COOKIE_SAMESITE="Strict")
db.crear()
firma = URLSafeTimedSerializer(app.secret_key, salt="conductor")

def conductor_actual():
    """Cada pestaña de conductor manda su propia credencial: así no se pisan entre sí."""
    try:
        return firma.loads(request.headers.get("X-Conductor", ""), max_age=12 * 3600)
    except BadData:
        return session.get("id") if session.get("rol") == "conductor" else None

def error(texto, codigo=400):
    return jsonify(error=texto), codigo

@app.get("/")
def inicio():
    return render_template("index.html")

@app.get("/api/datos")
def datos():
    rutas = ejecutar("SELECT * FROM ruta WHERE id IN (SELECT MIN(id) FROM ruta GROUP BY linea_id)")  # una por línea
    for r in rutas:
        r["paradas"] = s.recorrido(r["linea_id"])
        r["tramos"] = [s.paradas_de(t["id"]) for t in ejecutar("SELECT id FROM ruta WHERE linea_id=? ORDER BY id", (r["linea_id"],))]
        r["tarifas"] = ejecutar("SELECT * FROM tarifa WHERE linea_id=?", (r["linea_id"],))
        r["horario"] = ejecutar("SELECT * FROM horario WHERE linea_id=?", (r["linea_id"],))
    return jsonify(rutas=rutas, paradas=ejecutar("SELECT * FROM parada"), nocturno=s.ahora().strftime("%H:%M") >= "22:30")

@app.get("/api/micros/<int:ruta>/<int:parada>")
def micros(ruta, parada):
    return jsonify(s.micros(ruta, parada, s.ahora().strftime("%H:%M")))

@app.get("/api/buscar")
def buscar():
    a = request.args
    origen, destino = a.get("origen", type=int), a.get("destino", type=int)
    activas = {m["linea_id"] for m in ejecutar("SELECT linea_id FROM micro WHERE activo=1 AND latitud IS NOT NULL")}
    res = s.buscar(origen, destino, a.get("estudiante") == "1", s.ahora().strftime("%H:%M"), activas)
    if res:  # guarda el viaje de la primera opción
        nombre = lambda i: ejecutar("SELECT nombre FROM parada WHERE id=?", (i,))[0]["nombre"]
        viaje = ejecutar("INSERT INTO viaje(origen,destino,fecha) VALUES (?,?,?)", (nombre(origen), nombre(destino), s.ahora().isoformat()))
        ids = [ejecutar("INSERT INTO tramo(viaje_id,orden,ruta_id,subida_id,bajada_id) VALUES (?,?,?,?,?)",
                        (viaje, n, t["ruta_id"], t["subida_id"], t["bajada_id"])) for n, t in enumerate(res[0]["tramos"], 1)]
        if len(ids) == 2:
            ejecutar("INSERT INTO trasbordo(tramo_anterior_id,tramo_siguiente_id,metros_caminando) VALUES (?,?,?)", (*ids, res[0]["caminar"]))
    return jsonify(res)

@app.post("/api/login")
def login():
    d = request.get_json()
    u = ejecutar("SELECT * FROM usuario WHERE correo=?", (d.get("correo"),))
    if not u or not check_password_hash(u[0]["contrasena_hash"], d.get("clave", "")):
        return error("Correo o contraseña incorrectos", 401)
    session.clear()
    session.permanent = True
    session.update(id=u[0]["id"], rol=u[0]["rol"])
    return jsonify(rol=u[0]["rol"], token=firma.dumps(u[0]["id"]) if u[0]["rol"] == "conductor" else "")

@app.post("/api/salir")
def salir():
    if conductor_actual():
        ejecutar("UPDATE micro SET activo=0 WHERE conductor_id=?", (conductor_actual(),))
    session.clear()
    return jsonify(ok=True)

@app.post("/api/ubicacion")
def ubicacion():
    if not conductor_actual():
        return error("Solo conductores", 403)
    d = request.get_json()
    ejecutar("UPDATE micro SET activo=?, latitud=?, longitud=?, actualizado=? WHERE conductor_id=?",
             (int(bool(d.get("activo"))), d.get("latitud"), d.get("longitud"), s.ahora().isoformat(), conductor_actual()))
    return jsonify(ok=True)

@app.get("/api/mi-ruta")
def mi_ruta():
    f = ejecutar("SELECT linea_id FROM micro WHERE conductor_id=?", (conductor_actual(),))
    return jsonify(f[0]) if f else error("Sin micro asignado", 404)

# RN-14: qué puede modificar cada rol
ADMIN = {"linea": ["numero"], "ruta": ["linea_id", "nombre", "sentido"], "parada": ["nombre", "latitud", "longitud"],
         "ruta_parada": ["ruta_id", "orden", "parada_id"], "tarifa": ["linea_id", "tipo", "monto"],
         "horario": ["linea_id", "hora_inicio", "hora_fin"], "micro": ["capacidad"]}
OPERADOR = {"tarifa": ["monto"], "horario": ["hora_inicio", "hora_fin"], "micro": ["capacidad"]}

def permisos():
    return {"admin": ADMIN, "operador": OPERADOR}.get(session.get("rol"), {})

@app.get("/api/panel")
def panel():
    if not permisos():
        return error("Sin permiso", 403)
    return jsonify(campos=permisos(), filas={t: ejecutar(f"SELECT * FROM {t}") for t in permisos()})

@app.post("/api/panel/<tabla>")
def guardar(tabla):
    campos, d = permisos().get(tabla), request.get_json()
    if not campos:
        return error("Sin permiso", 403)
    ident, valores = d.get("id"), {c: d[c] for c in campos if str(d.get(c, "")).strip()}
    if not valores or str(valores.get("monto", 0)).startswith("-"):
        return error("Datos incompletos o monto negativo")
    if session["rol"] == "operador":
        propia = ejecutar(f"SELECT 1 FROM {tabla} t JOIN linea l ON l.id=t.linea_id WHERE t.id=? AND l.operador_id=?", (ident, session["id"]))
        if not propia:
            return error("Solo puedes modificar tu línea", 403)
    try:
        if ident:
            ejecutar(f"UPDATE {tabla} SET {','.join(c + '=?' for c in valores)} WHERE id=?", (*valores.values(), ident))
        else:
            ejecutar(f"INSERT INTO {tabla}({','.join(valores)}) VALUES ({','.join('?' * len(valores))})", tuple(valores.values()))
    except sqlite3.Error:
        return error("Datos inválidos, incompletos o repetidos")
    return jsonify(ok=True)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
