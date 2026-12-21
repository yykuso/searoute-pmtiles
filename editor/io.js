// ---------------- 読み込み・保存 ----------------

// 読み込んだときのファイルの更新時刻。保存の前に、ほかで書き換えられていないか確かめる
const fileTimes = new Map();
const fileKey = (dir, name) => `${dir.name}/${name}`;
async function readText(dir, name) {
  const file = await (await dir.getFileHandle(name)).getFile();
  fileTimes.set(fileKey(dir, name), file.lastModified);
  return file.text();
}
async function writeText(dir, name, text) {
  const handle = await dir.getFileHandle(name, { create: true });
  const w = await handle.createWritable();
  await w.write(text);
  await w.close();
  fileTimes.set(fileKey(dir, name), (await handle.getFile()).lastModified);
}
/** 読み込んだあとにほかで変更されたファイル（新しく作るファイルは対象外） */
async function changedOutside(dir, name) {
  const known = fileTimes.get(fileKey(dir, name));
  if (known === undefined) return false;
  try { return (await (await dir.getFileHandle(name)).getFile()).lastModified !== known; } catch { return false; }
}


async function load(root) {
  status("読み込み中…");
  fileTimes.clear();
  const geojsonDir = await root.getDirectoryHandle("geojson");
  const detailsDir = await root.getDirectoryHandle("details");
  const portsDir = await root.getDirectoryHandle("ports");
  state.layers = [];
  state.closed = [];
  state.details = new Map();
  state.cruises = new Map();
  state.cruiseDirty.clear();
  state.newCruises.clear();
  for (const layer of LAYERS) {
    const parsed = C.parseLayerText(await readText(geojsonDir, `${layer}.geojson`));
    state.layers.push({ layer, ...parsed, dirty: false });
    // 廃止した航路の線（地図データには入れない。表示だけ）
    try {
      const closed = C.parseLayerText(await readText(geojsonDir, `${layer}_closed.geojson`));
      state.closed.push(...closed.features.map((f) => ({ ...f, layer })));
    } catch { /* ファイルがなければ何もしない */ }
    const dir = await detailsDir.getDirectoryHandle(layer);
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind !== "file" || !name.endsWith(".json")) continue;
      const file = await handle.getFile();
      fileTimes.set(fileKey(dir, name), file.lastModified);
      state.details.set(`${layer}/${name.slice(0, -5)}`, JSON.parse(await file.text()));
    }
  }
  const cruiseDir = await detailsDir.getDirectoryHandle("seaRoute_cruise");
  for await (const [name, handle] of cruiseDir.entries()) {
    if (handle.kind !== "file" || !name.endsWith(".json")) continue;
    state.cruises.set(name.slice(0, -5), JSON.parse(await readText(cruiseDir, name)));
  }
  state.cruiseGeojsonText = await readText(geojsonDir, "seaRoute_cruise.geojson");
  state.ports = C.parsePorts(JSON.parse(await readText(portsDir, "ports.geojson")));
  try { state.review = JSON.parse(await readText(portsDir, "review-state.json")); } catch { state.review = { reviewed: {} }; }
  try { state.retired = JSON.parse(await readText(portsDir, "retired.json")); } catch { state.retired = []; }
  try { state.places = JSON.parse(await readText(portsDir, "places.json")); } catch { state.places = []; }
  state.edit = null;
  lineHistory.length = 0;
  try { state.urlReport = JSON.parse(await readText(root, "url-health-report.json")); } catch { state.urlReport = null; }
  state.placesDirty = false;
  state.root = root;
  state.dirtyDetails.clear();
  state.portsDirty = false;
  state.reviewDirty = false;
  state.retiredDirty = false;
  await mapReady;
  recompute();
  $("reload").disabled = false;
  status(`乗り場 ${state.ports.length} 件・航路 ${state.details.size} 件・周遊船 ${state.cruises.size} 件を読み込みました（${new Date().toLocaleTimeString("ja-JP")}）`);
}


/** 周遊船と乗り場から作り直した geojson/seaRoute_cruise.geojson の本文。読み込んだとき（前に書いたとき）と同じなら null */
function cruiseGeojsonToWrite() {
  if (!state.root) return null;
  const byId = portById();
  const { text } = CruiseCore.buildCruiseGeojson(state.cruises, (id) => byId.get(id)?.coord);
  return CruiseCore.sameText(text, state.cruiseGeojsonText) ? null : text;
}

function dirtyCount() {
  return state.dirtyDetails.size + state.layers.filter((l) => l.dirty).length + (state.portsDirty ? 1 : 0) + (state.reviewDirty ? 1 : 0) + (state.retiredDirty ? 1 : 0) + (state.placesDirty ? 1 : 0)
    + state.cruiseDirty.size + (cruiseGeojsonToWrite() === null ? 0 : 1);
}

async function save() {
  if (!state.root || !dirtyCount()) return;
  try {
    // 書くファイルを先に集め、ほかで変更されたものがあれば確かめてから書く
    const writes = [];
    const portsDir = await state.root.getDirectoryHandle("ports");
    if (state.portsDirty) writes.push([portsDir, "ports.geojson", C.serializePorts(state.ports)]);
    if (state.reviewDirty) writes.push([portsDir, "review-state.json", `${JSON.stringify(state.review, null, 2)}\n`]);
    if (state.retiredDirty) writes.push([portsDir, "retired.json", `${JSON.stringify(state.retired, null, 2)}\n`]);
    if (state.placesDirty) writes.push([portsDir, "places.json", C.serializePlaces(state.places)]);
    const detailsDir = await state.root.getDirectoryHandle("details");
    for (const key of state.dirtyDetails) {
      const [layer, routeId] = key.split("/");
      writes.push([await detailsDir.getDirectoryHandle(layer), `${routeId}.json`, `${JSON.stringify(state.details.get(key), null, 2)}\n`]);
    }
    const cruiseDir = await detailsDir.getDirectoryHandle("seaRoute_cruise");
    for (const cruiseId of state.cruiseDirty) writes.push([cruiseDir, `${cruiseId}.json`, `${JSON.stringify(state.cruises.get(cruiseId), null, 2)}\n`]);
    const geojsonDir = await state.root.getDirectoryHandle("geojson");
    for (const l of state.layers.filter((x) => x.dirty)) writes.push([geojsonDir, `${l.layer}.geojson`, l.lines.join(l.eol)]);
    // 周遊船の点は、周遊船か乗り場の位置が変わって中身が変わるときだけ作り直す（build-cruise-geojson.mjs と同じ LF の本文）
    const cruiseText = cruiseGeojsonToWrite();
    if (cruiseText !== null) writes.push([geojsonDir, "seaRoute_cruise.geojson", cruiseText]);
    const changed = [];
    for (const [dir, name] of writes) if (await changedOutside(dir, name)) changed.push(fileKey(dir, name));
    if (changed.length && !confirm(`読み込んだあとに、ほかで変更されたファイルがあります：\n${changed.join("\n")}\n\n上書きするとその変更は消えます。上書きしますか？\n（キャンセルして「再読み込み」すると最新を読めますが、このツールの未保存の変更は消えます）`)) {
      status("保存を中止しました（ほかで変更されたファイルがあるため）");
      return;
    }
    for (const [dir, name, text] of writes) await writeText(dir, name, text);
    const n = dirtyCount();
    state.dirtyDetails.clear();
    state.layers.forEach((l) => (l.dirty = false));
    state.portsDirty = false;
    state.reviewDirty = false;
    state.retiredDirty = false;
    state.placesDirty = false;
    state.cruiseDirty.clear();
    if (cruiseText !== null) state.cruiseGeojsonText = cruiseText;
    updateSaveButton();
    const problems = cruiseProblemCount();
    status(`${n} ファイルを保存しました${problems ? `（周遊船の問題 ${problems} 件。周遊船タブの「問題あり」で確認）` : ""}`);
  } catch (e) {
    console.error(e);
    alert(`保存に失敗：${e.message}`);
  }
}

function updateSaveButton() {
  const n = dirtyCount();
  $("save").disabled = n === 0;
  $("save").textContent = n ? `保存（${n}）` : "保存";
  $("save").className = n ? "primary" : "";
}
function markPortsDirty() { state.portsDirty = true; recompute(); }
function markDetailDirty(key) { state.jsonEdit = null; state.dirtyDetails.add(key); recompute(); }
function status(text) { $("status").textContent = text; }
