const $ = id => document.getElementById(id);
const api = async (url, body) => {
  const r = await fetch(url, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
};
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const opciones = l => l.map(x => `<option value="${x.id}">${esc(x.nombre)}</option>`).join("");
const bs = n => "Bs " + n.toFixed(2).replace(".", ",");
let datos, mapa, capa, marcas, reloj;

function ver(v) {
  ["buscar", "linea", "cuenta"].forEach(s => $(s).hidden = s !== v);
  if (v === "linea") dibujar();
}
document.querySelectorAll("nav button").forEach(b => b.onclick = () => ver(b.dataset.v));
const rutaActual = () => datos.rutas.find(r => r.id == $("ruta").value);

async function cargar() {
  datos = await api("/api/datos");
  $("origen").innerHTML = $("destino").innerHTML = opciones(datos.paradas);
  $("destino").selectedIndex = datos.paradas.length - 1;
  $("ruta").innerHTML = opciones(datos.rutas);
  cambiarRuta();
}
function cambiarRuta() {
  const r = rutaActual();
  $("parada").innerHTML = opciones(r.paradas);
  $("info").innerHTML = `<h2>Horario</h2>${r.horario.map(h => `<p>${esc(h.hora_inicio)} a ${esc(h.hora_fin)}</p>`).join("")}
    <h2>Tarifas</h2>${r.tarifas.map(t => `<p>${esc(t.tipo)}: ${bs(t.monto)}</p>`).join("")}
    <h2>Paradas</h2><ol>${r.paradas.map(p => `<li>${esc(p.nombre)}</li>`).join("")}</ol>`;
  if (!$("linea").hidden) dibujar();
}
function dibujar() {
  const r = rutaActual();
  if (window.L) {
    const pts = r.paradas.map(p => [p.latitud, p.longitud]);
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
    r.paradas.forEach(p => L.circleMarker([p.latitud, p.longitud]).bindTooltip(esc(p.nombre)).addTo(capa));
  }
  actualizar();
}
async function actualizar() {
  if ($("linea").hidden) return;
  const l = await api(`/api/micros/${$("ruta").value}/${$("parada").value}`);
  marcas?.clearLayers();
  l.forEach(m => marcas && L.circleMarker([m.latitud, m.longitud], { color: "#b45309", fillOpacity: 1, radius: 10 }).bindTooltip(esc(m.placa)).addTo(marcas));
  const min = l.map(m => m.minutos).filter(m => m !== null);
  $("aviso").textContent = min.length ? `Tu micro llega en ${Math.min(...min)} min` : l.length ? "Los micros activos ya pasaron tu parada." : "No hay micros activos.";
}
$("ruta").onchange = cambiarRuta;
$("parada").onchange = actualizar;
setInterval(actualizar, 10000);  // RNF-01

$("ir").onclick = async () => {
  const res = await api(`/api/buscar?origen=${$("origen").value}&destino=${$("destino").value}&estudiante=${+$("est").checked}`);
  $("res").innerHTML = res.length ? res.map(v => `<article>${v.tramos.map((t, i) =>
    `${i ? `<p><b>Trasbordo:</b> camina ${v.caminar} m</p>` : ""}<p><b>${esc(t.linea)}</b>: sube en ${esc(t.subir)}, baja en ${esc(t.bajar)} (${bs(t.monto)})</p>`).join("")}<p><b>Total: ${bs(v.total)}</b></p></article>`).join("")
    : "<p>No hay ruta disponible entre esas paradas a esta hora.</p>";
};

async function entrar(rol) {
  $("login").hidden = true;
  $("salir").hidden = false;
  $("conductor").hidden = rol !== "conductor";
  $("panel").hidden = !["admin", "operador"].includes(rol);
  if (!$("panel").hidden) panel();
}
$("entrar").onclick = async () => {
  try { entrar((await api("/api/login", { correo: $("correo").value, clave: $("clave").value })).rol); $("msg").textContent = ""; }
  catch (e) { $("msg").textContent = e.message; }
};
$("salir").onclick = async () => { clearInterval(reloj); await api("/api/salir", {}); location.reload(); };

async function panel() {
  const d = await api("/api/panel");
  $("panel").innerHTML = "<h2>Panel de administración</h2><p>Con ID se edita; sin ID se crea.</p>" + Object.entries(d.campos).map(([t, campos]) =>
    `<details><summary>${t}</summary><pre>${esc(d.filas[t].map(f => JSON.stringify(f)).join("\n"))}</pre>
     <form data-t="${t}">${["id", ...campos].map(c => `<input name="${c}" placeholder="${c}">`).join("")}<button>Guardar</button></form></details>`).join("");
  $("panel").querySelectorAll("form").forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    try { await api("/api/panel/" + f.dataset.t, Object.fromEntries(new FormData(f))); $("msg").textContent = "Guardado"; await cargar(); panel(); }
    catch (err) { $("msg").textContent = err.message; }
  });
}

const enviar = async (latitud, longitud, texto) => {
  await api("/api/ubicacion", { activo: true, latitud, longitud });
  $("estado").textContent = texto;
};
function detener() { clearInterval(reloj); }
$("gps").onclick = () => {
  detener();
  const leer = () => navigator.geolocation.getCurrentPosition(
    p => enviar(p.coords.latitude, p.coords.longitude, "Ubicación: activada (GPS)"),
    () => $("estado").textContent = "No se pudo leer el GPS. Acepta el permiso o usa el recorrido de prueba.");
  leer();
  reloj = setInterval(leer, 10000);
};
$("demo").onclick = async () => {
  detener();
  const yo = await api("/api/mi-ruta");
  const p = datos.rutas.find(r => r.linea_id === yo.linea_id).paradas;
  let paso = 0;
  const mover = () => {
    const i = Math.floor(paso / 6) % (p.length - 1), f = (paso++ % 6) / 6;
    enviar(p[i].latitud + (p[i + 1].latitud - p[i].latitud) * f, p[i].longitud + (p[i + 1].longitud - p[i].longitud) * f, "Ubicación: activada (simulada)");
  };
  mover();
  reloj = setInterval(mover, 10000);
};
$("parar").onclick = async () => {
  detener();
  await api("/api/ubicacion", { activo: false });
  $("estado").textContent = "Ubicación: desactivada";
};
cargar();
