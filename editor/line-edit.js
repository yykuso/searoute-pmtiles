// ---------------- 線の形の編集 ----------------
// 頂点をドラッグで移動（乗り場・ほかの線の端に吸着）、中点をドラッグで頂点を追加、右クリックで頂点を削除。
// geojson はその線の行の座標だけを書き換え、さわっていない頂点の数値の表記は変えない。

const SNAP_PX = 12;
const lineHistory = []; // 元に戻す用：{ layer, lineIndex, line }（変更前の行）
let lineDrag = null;    // { part, i, parts, moved, candidates }

const isEditing = (layer, lineIndex) => state.edit?.layer === layer && state.edit.lineIndex === lineIndex;
const toNum = (parts) => parts.map((part) => part.map((c) => [Number(c[0]), Number(c[1])]));
const layerOf = (layer) => state.layers.find((x) => x.layer === layer);
const featureAt = (layer, lineIndex) => layerOf(layer).features.find((x) => x.lineIndex === lineIndex);

/** 編集中の線の座標を geojson の行から読み直す（文字列のまま） */
function loadEditParts() {
  const e = state.edit;
  const coords = C.readCoordTexts(layerOf(e.layer).lines[e.lineIndex]);
  e.parts = e.multi ? coords : [coords];
}

function startLineEdit(layer, lineIndex) {
  const f = featureAt(layer, lineIndex);
  if (!f) return;
  toggleAddMode(false, true);
  state.edit = { layer, lineIndex, routeId: String(f.properties.routeId), multi: f.geometry.type === "MultiLineString" };
  loadEditParts();
  routeView().lineIndex = lineIndex;
  $("mapHint").style.display = "block";
  $("mapHint").textContent = "線の編集中：頂点をドラッグ／中点をドラッグで追加／右クリックで削除／Ctrl+Z で元に戻す／Esc で終了";
  renderPanel();
  refreshMap();
  fitTo(toNum(state.edit.parts).flat());
}

function endLineEdit() {
  state.edit = null;
  lineDrag = null;
  map.dragPan.enable();
  $("mapHint").style.display = "none";
  renderPanel();
  refreshMap();
}

function lineEditHelp() {
  if (!state.edit) return "";
  return `<div class="muted" style="margin-top:4px">頂点をドラッグで移動（乗り場・ほかの線の端に吸着。Alt を押しながらだと吸着しない）。
    辺の中点（半透明の点）をドラッグで頂点を追加、頂点を右クリックで削除。赤い枠は線の端。</div>
    <div class="actions"><button data-act="undoLine" ${lineHistory.length ? "" : "disabled"}>元に戻す（Ctrl+Z）${lineHistory.length ? `：${lineHistory.length}` : ""}</button></div>`;
}

/** 編集中の線（またはドラッグ中の仮の形）を地図に描く */
function drawEdit(parts) {
  if (!map.getSource("editVerts")) return;
  // 別の航路を選んだら編集をやめる
  const route = routeView();
  if (state.edit && (route?.layer !== state.edit.layer || String(route?.routeId) !== state.edit.routeId)) {
    state.edit = null;
    $("mapHint").style.display = "none";
  }
  const src = parts ?? (state.edit ? toNum(state.edit.parts) : null);
  if (!src) {
    for (const id of ["editLine", "editMids", "editVerts"]) map.getSource(id).setData(empty);
    return;
  }
  map.getSource("editLine").setData({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: src } });
  const verts = [];
  const mids = [];
  src.forEach((part, p) => part.forEach((c, i) => {
    verts.push({ type: "Feature", properties: { part: p, i, end: i === 0 || i === part.length - 1 }, geometry: { type: "Point", coordinates: c } });
    if (i > 0) {
      const a = part[i - 1];
      mids.push({ type: "Feature", properties: { part: p, i }, geometry: { type: "Point", coordinates: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2] } });
    }
  }));
  map.getSource("editVerts").setData({ type: "FeatureCollection", features: verts });
  map.getSource("editMids").setData({ type: "FeatureCollection", features: mids });
}

/** 吸着先：画面の近くにある乗り場と、編集中の線以外の線の端 */
function snapCandidates() {
  const b = map.getBounds();
  const inView = (c) => c[0] >= b.getWest() && c[0] <= b.getEast() && c[1] >= b.getSouth() && c[1] <= b.getNorth();
  const out = state.ports.map((p) => p.coord).filter(inView);
  for (const l of state.layers) {
    for (const f of l.features) {
      if (l.layer === state.edit.layer && f.lineIndex === state.edit.lineIndex) continue;
      for (const c of C.getEndpoints(f.geometry) ?? []) if (inView(c)) out.push(c);
    }
  }
  // 編集中の線の、ほかの部分の端（MultiLineString の部分どうしをつなぐ）
  state.edit.parts.forEach((part, p) => {
    if (p === lineDrag?.part) return;
    for (const c of [part[0], part[part.length - 1]]) out.push([Number(c[0]), Number(c[1])]);
  });
  return out;
}

function editMouseDown(e) {
  if (!state.edit || e.originalEvent.button !== 0) return;
  const hit = map.queryRenderedFeatures(e.point, { layers: ["editVerts", "editMids"] })[0];
  if (!hit) return;
  e.preventDefault();
  map.dragPan.disable();
  const parts = state.edit.parts.map((part) => part.map((c) => [...c]));
  const { part, i } = hit.properties;
  if (hit.layer.id === "editMids") parts[part].splice(i, 0, [round(e.lngLat.lng), round(e.lngLat.lat)]);
  lineDrag = { part, i, parts, moved: hit.layer.id === "editMids" };
  lineDrag.candidates = snapCandidates();
  document.addEventListener("mouseup", editMouseUp, { once: true });
}

function editMouseMove(e) {
  if (!lineDrag) return;
  let c = [round(e.lngLat.lng), round(e.lngLat.lat)];
  if (!e.originalEvent.altKey) {
    const px = lineDrag.candidates.map((x) => { const q = map.project(x); return [q.x, q.y]; });
    const n = C.nearestPoint(px, [e.point.x, e.point.y], SNAP_PX);
    if (n >= 0) c = lineDrag.candidates[n];
  }
  lineDrag.parts[lineDrag.part][lineDrag.i] = c;
  lineDrag.moved = true;
  drawEdit(toNum(lineDrag.parts));
}

function editMouseUp() {
  const d = lineDrag;
  lineDrag = null;
  map.dragPan.enable();
  map.getCanvas().style.cursor = "";
  if (d?.moved) applyLineEdit(d.parts, "頂点を動かしました");
  else drawEdit();
}

function editContextMenu(e) {
  e.preventDefault();
  const hit = map.queryRenderedFeatures(e.point, { layers: ["editVerts"] })[0];
  if (!hit) return;
  const { part, i } = hit.properties;
  if (state.edit.parts[part].length <= 2) { status("線の頂点は 2 つより減らせません"); return; }
  const parts = state.edit.parts.map((p) => p.map((c) => [...c]));
  parts[part].splice(i, 1);
  applyLineEdit(parts, "頂点を削除しました");
}

/** 編集した形を geojson の行に書き、元に戻す履歴と bbox を更新する */
function applyLineEdit(parts, message) {
  const e = state.edit;
  const l = layerOf(e.layer);
  const before = l.lines[e.lineIndex];
  const next = C.writeCoordTexts(before, e.multi ? parts : parts[0]);
  if (next === before) { drawEdit(); return; }
  lineHistory.push({ layer: e.layer, lineIndex: e.lineIndex, line: before });
  setLineText(e.layer, e.lineIndex, next);
  e.parts = parts;
  status(message);
  recompute();
}

function undoLineEdit() {
  const h = lineHistory.pop();
  if (!h) return;
  setLineText(h.layer, h.lineIndex, h.line);
  if (state.edit && isEditing(h.layer, h.lineIndex)) loadEditParts();
  status("元に戻しました");
  recompute();
}

/** 線の行を差し替え、地物の形と詳細データの bbox を合わせる */
function setLineText(layer, lineIndex, text) {
  const l = layerOf(layer);
  const f = featureAt(layer, lineIndex);
  l.lines[lineIndex] = text;
  f.geometry = JSON.parse(text.endsWith(",") ? text.slice(0, -1) : text).geometry;
  l.dirty = true;
  const key = C.routeKey(layer, f.properties.routeId);
  const d = state.details.get(key);
  if (!d) return;
  const bbox = C.computeBbox(routeFeatures(layer, f.properties.routeId));
  if (JSON.stringify(bbox) === JSON.stringify(d.bbox)) return;
  state.details.set(key, C.setDetailField(d, "bbox", bbox));
  state.dirtyDetails.add(key);
}

function createPortAt(coord) {
  if (!state.root) return;
  const nearest = state.ports
    .map((p) => ({ p, d: C.distanceMeters(coord, p.coord) }))
    .sort((a, b) => a.d - b.d)[0];
  const name = prompt("新しい乗り場の名前（待合所の位置として own で作ります）");
  if (!name) return;
  const region = prompt("地域コード（都道府県 2 桁、海外は国コード 2 文字）", nearest ? C.regionOf(nearest.p.portId) : "");
  if (!region) return;
  let portId;
  try {
    portId = C.nextPortId([...state.ports.map((p) => p.portId), ...state.retired], region.trim());
  } catch (e) { alert(e.message); return; }
  state.ports.push({ portId, name: name.trim(), source: "own", coord: [round(coord[0]), round(coord[1])] });
  status(`${portId} ${name} を追加しました`);
  markPortsDirty();
  const route = routeView();
  if (route && confirm(`表示中の航路（${route.routeId}）の portIds にも追加しますか？`)) addPortToRoute(portId);
  // 追加モード中は航路のまま。そうでなければ新しい乗り場を開く
  if (!state.addMode) selectPort(portId);
}
