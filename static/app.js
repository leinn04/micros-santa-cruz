const $ = id => document.getElementById(id);
let token = "";  // identifica al conductor de esta pestaña
const api = async (url, body) => {
  const headers = { "X-Conductor": token };
  const r = await fetch(url, body ? { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) } : { headers });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
};
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const opciones = l => l.map(x => `<option value="${x.id}">${esc(x.nombre)}</option>`).join("");
const bs = n => "Bs " + n.toFixed(2).replace(".", ",");
let datos, mapa, capa, marcas, reloj, vista = 0;  // vista: tramo que muestra el mapa

let pantalla = "buscar", rol = null;
function titulos() {
  const l = datos ? rutaActual().nombre : "Línea";
  const [a, b] = {
    buscar: ["¿A dónde vas?", "Transporte público de Santa Cruz"],
    vmapa: [`${l} en el mapa`, "Micros en tiempo real y paradas"],
    linea: [l, "Tarifas, horarios y paradas"],
    cuenta: rol === "conductor" ? ["Modo conductor", "Comparte tu ubicación"] : rol && rol !== "pasajero" ? ["Panel de administración", "Datos del sistema"] : ["Iniciar sesión", "Conductores y administración"]
  }[pantalla];
  $("titulo").textContent = a;
  $("subtitulo").textContent = b;
}
function ver(v) {
  pantalla = v;
  ["buscar", "vmapa", "linea", "cuenta"].forEach(s => $(s).hidden = s !== v);
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("activo", b.dataset.v === v));
  titulos();
  if (v === "vmapa") dibujar();
}
document.querySelectorAll("button[data-v]").forEach(b => b.onclick = () => ver(b.dataset.v));
const rutaActual = () => datos.rutas.find(r => r.id == $("ruta").value);

async function cargar() {
  datos = await api("/api/datos");
  $("origen").innerHTML = $("destino").innerHTML = opciones(datos.paradas);
  $("destino").selectedIndex = datos.paradas.length - 1;
  $("ruta").innerHTML = opciones(datos.rutas);
  cambiarRuta();
  ver(pantalla);
}
function cambiarRuta() {
  const r = rutaActual();
  vista = 0;
  $("parada").innerHTML = opciones(r.paradas);
  const tarjeta = (a, b) => `<div class="tarjeta"><b>${a}</b><small>${b}</small></div>`;
  $("info").innerHTML = `<h2>Tarifas</h2>${r.tarifas.map(x => tarjeta(bs(x.monto), esc(x.tipo))).join("")}
    <h2>Horario</h2>${r.horario.map(h => tarjeta(`${esc(h.hora_inicio)} a ${esc(h.hora_fin)}`, "Todos los días")).join("")}
    <h2>Paradas</h2>${r.paradas.map((p, i) => tarjeta(esc(p.nombre), i === 0 ? "Punto de partida" : i === r.paradas.length - 1 ? "Punto final" : "Parada intermedia")).join("")}`;
  titulos();
  if (!$("vmapa").hidden) dibujar();
}
function dibujar() {
  const r = rutaActual(), tramo = r.tramos[vista];
  $("trasbordo").hidden = r.tramos.length < 2;
  $("trasbordo").textContent = vista ? "Volver al primer tramo" : "Ver trasbordo";
  if (window.L) {
    const pts = tramo.map(p => [p.latitud, p.longitud]);
    if (!mapa) {
      mapa = L.map("mapa");
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }).addTo(mapa);
      capa = L.layerGroup().addTo(mapa);
      marcas = L.layerGroup().addTo(mapa);
    }
    mapa.invalidateSize();
    capa.clearLayers();
    mapa.fitBounds(pts, { padding: [30, 30] });
    L.polyline(pts, { color: "#1745a2" }).addTo(capa);
    tramo.forEach(p => L.circleMarker([p.latitud, p.longitud]).bindTooltip(esc(p.nombre)).addTo(capa));
  }
  actualizar();
}
async function actualizar() {
  if ($("vmapa").hidden) return;
  $("sel").textContent = `Parada seleccionada: ${$("parada").selectedOptions[0].text}`;
  const l = await api(`/api/micros/${$("ruta").value}/${$("parada").value}`);
  marcas?.clearLayers();
  l.forEach(m => marcas && L.circleMarker([m.latitud, m.longitud], { color: "#b45309", fillOpacity: 1, radius: 10 }).bindTooltip(esc(m.placa)).addTo(marcas));
  const min = l.map(m => m.minutos).filter(m => m !== null);
  $("aviso").textContent = min.length ? `Tu micro llega en ${Math.min(...min)} min` : l.length ? "Los micros activos ya pasaron tu parada." : "No hay micros activos.";
}
$("ruta").onchange = cambiarRuta;
$("trasbordo").onclick = () => { vista = 1 - vista; dibujar(); };
$("parada").onchange = actualizar;
setInterval(actualizar, 10000);  // RNF-01

async function buscarLinea() {
  try {
    const res = await api(`/api/buscar?origen=${$("origen").value}&destino=${$("destino").value}&estudiante=${+$("est").checked}`);
    for (const v of res) for (const t of v.tramos) {
      const l = await api(`/api/micros/${t.ruta_id}/${t.subida_id}`);
      const min = l.map(m => m.minutos).filter(m => m !== null);
      t.espera = min.length ? `Tu micro llega a ${t.subir} en ${Math.min(...min)} min` : l.length ? "El micro ya pasó tu parada" : "No hay micros activos";
    }
    $("res").innerHTML = res.length ? res.map(v => `<article>${v.tramos.map((t, i) =>
      `${i ? `<p><b>Trasbordo:</b> ${v.caminar ? `camina ${v.caminar} m` : `cambia de micro en ${esc(t.subir)}`}</p>` : ""}<p><b>${esc(t.linea)}</b>: sube en ${esc(t.subir)}, baja en ${esc(t.bajar)} (${t.monto ? bs(t.monto) : "sin costo extra"})<br>${esc(t.espera)}</p>`).join("")}<p><b>Total: ${bs(v.total)}</b></p></article>`).join("")
      : "<p class=\"tarjeta\">No hay micros activos que hagan ese viaje ahora. Revisa también el orden de las paradas y el horario.</p>";
  } catch (e) {
    $("res").innerHTML = `<p>Error al buscar: ${esc(e.message)}</p>`;
  }
  $("res").scrollIntoView({ block: "nearest" });
}
$("ir").onclick = buscarLinea;

async function entrar(r) {
  rol = r;
  titulos();
  $("login").hidden = true;
  $("salir").hidden = false;
  $("conductor").hidden = rol !== "conductor";
  $("panel").hidden = !["admin", "operador"].includes(rol);
  if (!$("panel").hidden) panel();
}
$("entrar").onclick = async () => {
  try { const u = await api("/api/login", { correo: $("correo").value, clave: $("clave").value }); token = u.token; entrar(u.rol); $("msg").textContent = ""; }
  catch (e) { $("msg").textContent = e.message; }
};
$("salir").onclick = async () => { clearInterval(reloj); await api("/api/salir", {}); location.reload(); };

async function panel() {
  const d = await api("/api/panel");
  $("panel").innerHTML = "<p>Con ID se edita; sin ID se crea.</p>" + Object.entries(d.campos).map(([t, campos]) =>
    `<details><summary>${t}</summary><pre>${esc(d.filas[t].map(f => JSON.stringify(f)).join("\n"))}</pre>
     <form data-t="${t}">${["id", ...campos].map(c => `<input name="${c}" placeholder="${c}">`).join("")}<button>Guardar</button></form></details>`).join("");
  $("panel").querySelectorAll("form").forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    try { await api("/api/panel/" + f.dataset.t, Object.fromEntries(new FormData(f))); $("msg").textContent = "Guardado"; await cargar(); panel(); }
    catch (err) { $("msg").textContent = err.message; }
  });
}

let turno = 0;  // evita que una lectura atrasada vuelva a encender el GPS
function detener() { clearInterval(reloj); turno++; }
const miRecorrido = async () => {
  const yo = await api("/api/mi-ruta");
  return datos.rutas.find(r => r.linea_id === yo.linea_id).paradas;
};
// siguiente parada según el tramo del recorrido más cercano al micro
const proxima = (lat, lon, p) => {
  const d = (a, b) => Math.hypot((a.latitud - b.latitud) * 110540, (a.longitud - b.longitud) * 106000);
  const yo = { latitud: lat, longitud: lon };
  const desvio = k => d(p[k], yo) + d(yo, p[k + 1]) - d(p[k], p[k + 1]);
  let i = 0;
  for (let k = 1; k < p.length - 1; k++) if (desvio(k) <= desvio(i)) i = k;
  return p[i + 1].nombre;
};
const enviar = async (latitud, longitud, texto, p, miTurno) => {
  const fin = p.at(-1);
  if (miTurno !== turno) return;
  await api("/api/ubicacion", { activo: true, latitud, longitud });
  if (miTurno !== turno) return;
  $("estado").textContent = texto;
  $("prox").textContent = proxima(latitud, longitud, p);
  // a menos de 50 m de la última parada se apaga solo
  if (Math.hypot((latitud - fin.latitud) * 110540, (longitud - fin.longitud) * 106000) < 50) {
    detener();
    await api("/api/ubicacion", { activo: false });
    $("estado").textContent = `Llegaste a ${fin.nombre}. Ubicación: desactivada`;
  }
};
$("gps").onclick = async () => {
  detener();
  const mio = turno, ruta = await miRecorrido();
  const leer = () => navigator.geolocation.getCurrentPosition(
    p => enviar(p.coords.latitude, p.coords.longitude, "Ubicación: activada (GPS)", ruta, mio),
    () => $("estado").textContent = "No se pudo leer el GPS. Acepta el permiso o usa el recorrido de prueba.");
  if (mio !== turno) return;
  reloj = setInterval(leer, 10000);
  leer();
};
$("demo").onclick = async () => {
  detener();
  const mio = turno, p = await miRecorrido(), pasos = 3;
  let paso = 0;
  const mover = () => {
    const i = Math.min(Math.floor(paso / pasos), p.length - 2), f = paso++ / pasos - i;
    enviar(p[i].latitud + (p[i + 1].latitud - p[i].latitud) * f, p[i].longitud + (p[i + 1].longitud - p[i].longitud) * f, "Ubicación: activada (simulada)", p, mio);
  };
  if (mio !== turno) return;
  reloj = setInterval(mover, 10000);
  mover();
};
$("parar").onclick = async () => {
  detener();
  await api("/api/ubicacion", { activo: false });
  $("estado").textContent = "Ubicación: desactivada";
};
cargar();