// ---------------- 地図 ----------------

const map = new maplibregl.Map({
  container: "map",
  center: [137, 37],
  zoom: 5,
  maxZoom: 19,
  // 土台は OpenFreeMap（OSM データの世界地図。キー不要・file:// からも使える）。
  // OSM 本家のタイルは file:// から開くと Referer がなく 403 になるので使わない。
  style: "https://tiles.openfreemap.org/styles/liberty",
});
// その上に国土地理院の航空写真・標準地図を重ねる。国外はタイルがないので、下の世界地図が見える
const GSI = "<a href='https://maps.gsi.go.jp/development/ichiran.html' target='_blank'>国土地理院</a>";
// 国土地理院のタイルは国外だと粗い画像になり下の世界地図を覆うので、日本周辺だけ読む
const JAPAN_BOUNDS = [122.5, 20, 154, 46];
map.on("load", () => {
  map.addSource("photo", { type: "raster", tiles: ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"], tileSize: 256, maxzoom: 18, bounds: JAPAN_BOUNDS, attribution: GSI });
  map.addSource("std", { type: "raster", tiles: ["https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 18, bounds: JAPAN_BOUNDS, attribution: GSI });
  map.addLayer({ id: "photo", type: "raster", source: "photo" });
  map.addLayer({ id: "std", type: "raster", source: "std", layout: { visibility: "none" } });
});
const mapReady = new Promise((resolve) => map.on("load", resolve));

const empty = { type: "FeatureCollection", features: [] };
let labelMarkers = [];
let dragMarker = null;
const hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
const routePopup = new maplibregl.Popup({ closeButton: true, closeOnClick: true, maxWidth: "360px" });

mapReady.then(() => {
  map.addSource("lines", { type: "geojson", data: empty });
  map.addSource("routeLines", { type: "geojson", data: empty });
  map.addSource("focusLine", { type: "geojson", data: empty });
  map.addSource("closedLines", { type: "geojson", data: empty });
  map.addSource("ports", { type: "geojson", data: empty });
  map.addLayer({ id: "lines", type: "line", source: "lines", paint: { "line-color": "#ffffff", "line-opacity": 0.6, "line-width": 1.5 } });
  // 細い線はクリックしにくいので、見えない太い線でクリックを受ける
  map.addLayer({ id: "linesHit", type: "line", source: "lines", paint: { "line-color": "#000000", "line-opacity": 0, "line-width": 12 } });
  map.addLayer({ id: "closedLines", type: "line", source: "closedLines", paint: { "line-color": "#6b7280", "line-width": 4, "line-dasharray": [2, 1.5] } });
  map.addLayer({ id: "routeLines", type: "line", source: "routeLines", paint: { "line-color": KIND_COLORS.route, "line-width": 4 } });
  map.addLayer({ id: "focusLine", type: "line", source: "focusLine", paint: { "line-color": "#f97316", "line-width": 5 } });
  map.addLayer({
    id: "ports", type: "circle", source: "ports",
    paint: {
      "circle-radius": ["match", ["get", "inRoute"], ["main", "alt", "place", "cruiseSel"], 7, 5],
      "circle-color": ["match", ["get", "source"], "own", "#059669", "#f97316"],
      "circle-stroke-color": ["match", ["get", "inRoute"], "main", KIND_COLORS.route, "alt", "#9333ea", "place", KIND_COLORS.place, ["cruise", "cruiseSel"], KIND_COLORS.cruise, "#ffffff"],
      "circle-stroke-width": ["match", ["get", "inRoute"], ["main", "alt", "place", "cruise", "cruiseSel"], 3, 1.5],
    },
  });
  map.on("mouseenter", "ports", (e) => {
    map.getCanvas().style.cursor = "pointer";
    const p = e.features[0].properties;
    hoverPopup.setLngLat(e.lngLat).setHTML(`${esc(p.portId)} ${esc(p.name)}（${esc(p.source)}）`).addTo(map);
  });
  // 線の形の編集（頂点・中点）。乗り場より上に描く
  map.addSource("editLine", { type: "geojson", data: empty });
  map.addSource("editMids", { type: "geojson", data: empty });
  map.addSource("editVerts", { type: "geojson", data: empty });
  map.addLayer({ id: "editLine", type: "line", source: "editLine", paint: { "line-color": "#f97316", "line-width": 3 } });
  map.addLayer({ id: "editMids", type: "circle", source: "editMids", paint: { "circle-radius": 4, "circle-color": "#f97316", "circle-opacity": 0.5, "circle-stroke-color": "#ffffff", "circle-stroke-width": 1 } });
  map.addLayer({
    id: "editVerts", type: "circle", source: "editVerts",
    paint: {
      "circle-radius": ["case", ["get", "end"], 7, 5],
      "circle-color": "#ffffff",
      "circle-stroke-color": ["case", ["get", "end"], "#b91c1c", "#f97316"],
      "circle-stroke-width": 3,
    },
  });
  for (const id of ["editVerts", "editMids"]) {
    map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "move"; });
    map.on("mouseleave", id, () => { if (!lineDrag) map.getCanvas().style.cursor = ""; });
  }
  map.on("mousedown", editMouseDown);
  map.on("mousemove", editMouseMove);
  map.on("mouseleave", "ports", () => { map.getCanvas().style.cursor = ""; hoverPopup.remove(); });
  map.on("click", "ports", (e) => {
    // 線の編集中に頂点・中点を押したときは何もしない（それ以外は selectPort が案内を出して切り替えない）
    if (state.edit && map.queryRenderedFeatures(e.point, { layers: ["editVerts", "editMids"] }).length) return;
    const portId = e.features[0].properties.portId;
    if (pickCruisePort(portId)) return;
    if (state.addMode && routeView()) addPortToRoute(portId);
    else selectPort(portId);
  });
  map.on("contextmenu", (e) => {
    // 線の編集中は右クリックで頂点を消す（乗り場は作らない）
    if (state.edit) { editContextMenu(e); return; }
    createPortAt([e.lngLat.lng, e.lngLat.lat]);
  });
  // 航路の線をクリックしたら、その航路を選ぶ（重なっていれば一覧から選ぶ）
  map.on("mouseenter", "linesHit", () => { if (!state.addMode && !state.edit) map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", "linesHit", () => { if (!lineDrag) map.getCanvas().style.cursor = ""; });
  map.on("click", "linesHit", (e) => {
    if (map.queryRenderedFeatures(e.point, { layers: ["ports"] }).length) return;
    if (state.edit && map.queryRenderedFeatures(e.point, { layers: ["editVerts", "editMids"] }).length) return;
    if (editBusy()) return;
    const routes = [...new Map(e.features.map((f) => [`${f.properties.layer}/${f.properties.routeId}`, f.properties])).values()];
    if (routes.length === 1) { selectRoute(routes[0].layer, String(routes[0].routeId)); return; }
    const box = document.createElement("div");
    box.style.cssText = "max-height:220px;overflow:auto";
    for (const r of routes) {
      const d = state.details.get(C.routeKey(r.layer, r.routeId));
      const b = document.createElement("button");
      b.style.cssText = "display:block;width:100%;text-align:left;margin:2px 0";
      b.textContent = `${r.routeId} ${d ? `${d.businessName ?? ""} ${d.routeName ?? ""}` : ""}`;
      b.onclick = () => { routePopup.remove(); selectRoute(r.layer, String(r.routeId)); };
      box.appendChild(b);
    }
    routePopup.setLngLat(e.lngLat).setDOMContent(box).addTo(map);
  });
});

const BACKGROUNDS = [
  { id: "photo", label: "航空写真" },
  { id: "std", label: "地図（地理院）" },
  { id: "world", label: "地図（世界）" }, // 国土地理院のレイヤーを隠して OpenFreeMap だけにする
];
function setBackground(bg) {
  state.bg = bg;
  map.setLayoutProperty("photo", "visibility", bg === "photo" ? "visible" : "none");
  map.setLayoutProperty("std", "visibility", bg === "std" ? "visible" : "none");
  map.setPaintProperty("lines", "line-color", bg === "photo" ? "#ffffff" : "#6b7280");
  $("bg").textContent = `背景：${BACKGROUNDS.find((b) => b.id === bg).label}`;
}

function closedFeatures(layer, routeId) {
  return (state.closed ?? []).filter((f) => f.layer === layer && String(f.properties.routeId) === String(routeId));
}
function routeFeatures(layer, routeId) {
  return state.layers.find((l) => l.layer === layer)?.features.filter((f) => String(f.properties.routeId) === String(routeId)) ?? [];
}

function refreshMap() {
  if (!map.getSource("ports")) return;
  const route = routeView();
  const routeDetail = route ? state.details.get(C.routeKey(route.layer, route.routeId)) : null;
  const routeIds = new Set(routeDetail?.portIds ?? []);
  // 地名を開いているときは、その地名の乗り場を強調する
  const placeId = state.view?.kind === "place" ? state.view.placeId : null;
  const placeIds = new Set(placeId ? state.ports.filter((p) => p.placeId === placeId).map((p) => p.portId) : []);
  const altIds = new Set((routeDetail?.altPorts ?? []).map((a) => a.portId));
  const cruiseIds = new Set([...state.cruises.values()].map((c) => c.portId));
  // 周遊船を開いているときは、その乗り場を強調する
  const cruise = state.view?.kind === "cruise" ? state.cruises.get(state.view.cruiseId) : null;
  map.getSource("lines").setData({ type: "FeatureCollection", features: state.layers.flatMap((l) => l.features.map((f) => ({ ...stripFeature(f), properties: { routeId: f.properties.routeId, layer: l.layer } }))) });
  map.getSource("ports").setData({
    type: "FeatureCollection",
    features: state.ports.map((p) => ({
      type: "Feature",
      properties: { portId: p.portId, name: p.name, source: p.source, inRoute: routeIds.has(p.portId) ? "main" : altIds.has(p.portId) ? "alt" : placeIds.has(p.portId) ? "place" : cruise?.portId === p.portId ? "cruiseSel" : cruiseIds.has(p.portId) ? "cruise" : "" },
      geometry: { type: "Point", coordinates: p.coord },
    })),
  });
  const rf = route ? routeFeatures(route.layer, route.routeId) : [];
  map.getSource("routeLines").setData({ type: "FeatureCollection", features: rf.map(stripFeature) });
  map.getSource("closedLines").setData({ type: "FeatureCollection", features: route ? closedFeatures(route.layer, route.routeId).map(stripFeature) : [] });
  const focus = route?.lineIndex != null ? rf.filter((f) => f.lineIndex === route.lineIndex) : [];
  map.getSource("focusLine").setData({ type: "FeatureCollection", features: focus.map(stripFeature) });

  labelMarkers.forEach((m) => m.remove());
  labelMarkers = [];
  const byId = portById();
  for (const id of routeIds) {
    const p = byId.get(id);
    if (p) addLabel(p.coord, p.name, "route", [0, -14]);
  }
  for (const id of placeIds) {
    const p = byId.get(id);
    if (p) addLabel(p.coord, p.name, "place", [0, -14]);
  }
  if (cruise?.portId && byId.get(cruise.portId)) addLabel(byId.get(cruise.portId).coord, cruise.cruiseName || state.view.cruiseId, "cruise", [0, -14]);
  for (const a of routeDetail?.altPorts ?? []) {
    const p = byId.get(a.portId);
    if (p) addLabel(p.coord, `${p.name}（${a.note || "条件付き"}）`, "alt", [0, -14]);
  }
  for (const f of focus.length ? focus : rf) {
    const ends = C.getEndpoints(f.geometry);
    if (!ends) continue;
    addLabel(ends[0], `始: ${f.properties.portName1}`, "end", [0, 16]);
    addLabel(ends[1], `終: ${f.properties.portName2}`, "end", [0, 16]);
  }

  drawEdit();

  if (dragMarker) { dragMarker.remove(); dragMarker = null; }
  const sel = state.view?.kind === "port" && byId.get(state.view.portId);
  if (sel) {
    const el = document.createElement("div");
    el.className = "drag";
    el.title = "ドラッグで待合所へ移動";
    dragMarker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(sel.coord).addTo(map);
    dragMarker.on("dragend", () => {
      const { lng, lat } = dragMarker.getLngLat();
      sel.coord = [round(lng), round(lat)];
      if (sel.source !== "own") sel.source = "own";
      markPortsDirty();
    });
  }
}
const round = (v) => Math.round(v * 1e8) / 1e8;
const stripFeature = (f) => ({ type: "Feature", properties: { routeId: f.properties.routeId }, geometry: f.geometry });
function addLabel(coord, text, cls, offset) {
  const el = document.createElement("div");
  el.className = `lbl ${cls}`;
  el.textContent = text;
  labelMarkers.push(new maplibregl.Marker({ element: el, offset }).setLngLat(coord).addTo(map));
}

function fitTo(coords, maxZoom = 16) {
  if (!coords.length) return;
  const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
  coords.forEach((c) => b.extend(c));
  map.fitBounds(b, { padding: 80, maxZoom, duration: 600 });
}
