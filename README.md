# Micros Santa Cruz
Sistema web (Flask + SQLite): búsqueda con trasbordo, mapa, micros activos, tarifas, horarios, conductor y panel.

## Ejecutar
    python -m pip install -r requirements.txt
    python app.py
Abrir http://localhost:5000 (la base `micros.db` se crea sola; bórrala para reiniciar).

## Usuarios de prueba (contraseña demo123)
admin@micros.bo, operador@micros.bo, conductor@micros.bo, conductor2@micros.bo

## Estructura
app.py (rutas web) · servicios.py (reglas) · db.py (datos) · schema.sql y datos.sql · templates/ y static/ (interfaz)

El GPS del celular requiere HTTPS o localhost; el mapa requiere internet. Las paradas son de ejemplo.
