"""Casos de prueba funcionales (ejecución manual): python pruebas.py"""
import db, servicios as s
db.crear()
casos = [
    ("CP-01", "Línea directa Parada 1 a 3, 10:00", "1 tramo, Bs 3.50", lambda: s.buscar(1, 3, False, "10:00"), lambda r: len(r[0]["tramos"]) == 1 and r[0]["total"] == 3.5),
   ("CP-02", "Trasbordo Parada 1 a 5, 10:00", "2 tramos, Bs 3.50", lambda: s.buscar(1, 5, False, "10:00"), lambda r: len(r[0]["tramos"]) == 2 and r[0]["total"] == 3.5),
    ("CP-03", "Estudiante de noche, 23:00", "Bs 1.00", lambda: s.buscar(1, 3, True, "23:00"), lambda r: r[0]["total"] == 1),
     ("CP-04", "Tarifa nocturna, 23:00", "Bs 4.00", lambda: s.buscar(1, 3, False, "23:00"), lambda r: r[0]["total"] == 4),
    ("CP-05", "Fuera de horario, 02:00", "Sin resultados", lambda: s.buscar(1, 3, False, "02:00"), lambda r: r == []),
]
for codigo, nombre, esperado, accion, ok in casos:
    print(codigo, "|", nombre, "|", esperado, "|", "APROBADO" if ok(accion()) else "FALLÓ")
