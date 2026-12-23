"""Capa de datos: SQLite en el archivo micros.db (se crea solo la primera vez)."""
import os, sqlite3
from werkzeug.security import generate_password_hash

BASE = os.path.dirname(os.path.abspath(__file__))
RUTA = os.path.join(BASE, "micros.db")

def ejecutar(sql, args=()):
    con = sqlite3.connect(RUTA)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    try:
        with con:
            cur = con.execute(sql, args)
            return [dict(f) for f in cur] if cur.description else cur.lastrowid
    finally:
        con.close()

def crear():
    if os.path.exists(RUTA):
        return
    con = sqlite3.connect(RUTA)
    for archivo in ("schema.sql", "datos.sql"):
        with open(os.path.join(BASE, archivo), encoding="utf-8") as f:
            con.executescript(f.read())
    for i, rol, linea in ((1, "admin", None), (2, "operador", 1), (3, "conductor", 1), (4, "conductor", 2)):
        nombre = rol if i < 4 else "conductor2"
        con.execute("INSERT INTO usuario(id,nombre,correo,contrasena_hash,rol) VALUES (?,?,?,?,?)",
                    (i, nombre, f"{nombre}@micros.bo", generate_password_hash("demo123"), rol))
        if rol == "operador":
            con.execute("UPDATE linea SET operador_id=? WHERE id=?", (i, linea))
        if rol == "conductor":
            con.execute("INSERT INTO micro(linea_id,conductor_id,placa,capacidad) VALUES (?,?,?,30)", (linea, i, f"DEMO-{i}"))
    con.commit()
    con.close()
