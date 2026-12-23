INSERT INTO linea(id,numero) VALUES (1,'1'),(2,'2');
INSERT INTO ruta VALUES (1,1,'Línea 1','ida'),(2,1,'Línea 1','ida'),(3,2,'Línea 2','ida');
INSERT INTO parada VALUES (1,'Parada 1',-17.7900,-63.1900),(2,'Parada 2',-17.7840,-63.1820),(3,'Parada 3',-17.7750,-63.1780),(4,'Parada 4',-17.7700,-63.1700),(5,'Parada 5',-17.7640,-63.1650);
INSERT INTO ruta_parada VALUES (1,1,1),(1,2,2),(1,3,3),(2,1,3),(2,2,4),(2,3,5),(3,1,1),(3,2,2),(3,3,3),(3,4,4);
INSERT INTO tarifa(linea_id,tipo,monto) VALUES (1,'normal',3.5),(1,'estudiante',1),(1,'nocturna',4),(2,'normal',3.5),(2,'estudiante',1),(2,'nocturna',4);
INSERT INTO horario(linea_id,hora_inicio,hora_fin) VALUES (1,'05:30','23:30'),(2,'05:30','23:30');