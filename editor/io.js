// ---------------- 読み込み・保存 ----------------

// 読み込んだときのファイルの更新時刻。保存の前に、ほかで書き換えられていないか確かめる
let fileTimes = new Map();
const fileKey = (dir, name) => `${dir.name}/${name}`;
// 読み込み・保存の途中か。重ねて動かすと、更新時刻や未保存の印が食い違うため 1 つずつにする
let ioBusy = false;
function ioBusyNotice() {
  if (ioBusy) status("読み込み・保存の途中です。終わってからもう一度操作してください");
  return ioBusy;
}

async function readText(dir, name, times) {
  const file = await (await dir.getFileHandle(name)).getFile();
  const text = await file.text();
  times.set(fileKey(dir, name), file.lastModified);
  return text;
}
async function writeText(dir, name, text) {
  const handle = await dir.getFileHandle(name, { create: true });
  const w = await handle.createWritable();
  await w.write(text);
  await w.close();
  fileTimes.set(fileKey(dir, name), (await handle.getFile()).lastModified);
}
/** ファイル・フォルダがないときだけ fallback を返す。ほかの失敗（読めない・権限がないなど）はそのまま投げる */
async function orIfMissing(promise, fallback) {
  try { return await promise; } catch (e) {
    if (e.name === "NotFoundError") return fallback;
    throw e;
  }
}
/** 書くと消えてしまう、ほかでの変更があるか。"changed"（読み込んだあとに変更された）| "exists"（新しく作るはずが既にある）| false */
async function changedOutside(dir, name) {
  const handle = await orIfMissing(dir.getFileHandle(name), null);
  if (!handle) return false;
  const known = fileTimes.get(fileKey(dir, name));
  if (known === undefined) return "exists";
  const file = await orIfMissing(handle.getFile(), null);
  return file && file.lastModified !== known ? "changed" : false;
}

/** Claude確認のフォルダ tools/review。なければ null（create なら作る） */
async function claudeReviewDir(root, create = false) {
  const tools = await orIfMissing(root.getDirectoryHandle("tools", { create }), null);
  return tools && orIfMissing(tools.getDirectoryHandle("review", { create }), null);
}

/** フォルダを全部読んで { data, times } を返す。state には触らない（途中で失敗しても今の内容を壊さないため） */
async function readFolder(root) {
  const times = new Map();
  const geojsonDir = await root.getDirectoryHandle("geojson");
  const detailsDir = await root.getDirectoryHandle("details");
  const portsDir = await root.getDirectoryHandle("ports");
  const data = { layers: [], closed: [], details: new Map(), cruises: new Map() };
  const readJson = async (dir, name) => JSON.parse(await readText(dir, name, times));
  /** フォルダの中の *.json を全部読み、put(拡張子を除いた名前, 中身) に渡す */
  const readJsonFiles = async (dir, put) => {
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind === "file" && name.endsWith(".json")) put(name.slice(0, -5), await readJson(dir, name));
    }
  };
  for (const layer of LAYERS) {
    data.layers.push({ layer, ...C.parseLayerText(await readText(geojsonDir, `${layer}.geojson`, times)), dirty: false });
    // 廃止した航路の線（地図データには入れない。表示だけ）
    const closedText = await orIfMissing(readText(geojsonDir, `${layer}_closed.geojson`, times), null);
    if (closedText !== null) data.closed.push(...C.parseLayerText(closedText).features.map((f) => ({ ...f, layer })));
    await readJsonFiles(await detailsDir.getDirectoryHandle(layer), (id, d) => data.details.set(`${layer}/${id}`, d));
  }
  // 周遊船のフォルダ・geojson がない古いフォルダは、周遊船 0 件として扱う
  const cruiseDir = await orIfMissing(detailsDir.getDirectoryHandle("seaRoute_cruise"), null);
  if (cruiseDir) await readJsonFiles(cruiseDir, (id, d) => data.cruises.set(id, d));
  data.cruiseGeojsonText = await orIfMissing(readText(geojsonDir, "seaRoute_cruise.geojson", times), null);
  data.ports = C.parsePorts(await readJson(portsDir, "ports.geojson"));
  data.review = await orIfMissing(readJson(portsDir, "review-state.json"), { reviewed: {} });
  data.retired = await orIfMissing(readJson(portsDir, "retired.json"), []);
  data.places = await orIfMissing(readJson(portsDir, "places.json"), []);
  // Claude確認の項目と返事（tools/ は git に入れないので、ない環境では 0 件）
  const reviewDir = await claudeReviewDir(root);
  data.claudeItems = reviewDir ? await orIfMissing(readJson(reviewDir, "items.json"), []) : [];
  data.claudeReplies = reviewDir ? await orIfMissing(readJson(reviewDir, "replies.json"), {}) : {};
  // URL チェックの結果は表示だけに使う（書かない）ので、読めなくても続ける
  try { data.urlReport = await readJson(root, "url-health-report.json"); } catch { data.urlReport = null; }
  return { data, times };
}

/** 判定ルール（core.js・cruise-core.js）を読み直し、今使っているものの中身を入れ替える。ページを開いたあとの変更を取り込むため */
async function reloadRules() {
  for (const [file, name, current] of [["core.js", "EditorCore", C], ["cruise-core.js", "CruiseCore", CruiseCore]]) {
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `${file}?t=${Date.now()}`; // 前に読んだ内容を使わせない
      s.onload = resolve;
      s.onerror = () => reject(new Error(`${file} を読み込めません`));
      document.head.append(s);
    }).finally(() => document.head.querySelector(`script[src^="${file}?"]`)?.remove());
    window[name] = Object.assign(current, window[name]);
  }
}

/** 読み直しの前後で比べる問題の件数（タブの数字と同じ） */
const PROBLEM_TABS = [["routeIssue", "航路"], ["cruiseIssue", "周遊船"], ["portIssue", "港"], ["placeIssue", "地名"]];
const problemCounts = () => PROBLEM_TABS.map(([tab]) => tabCount(tab));

async function load(root) {
  if (ioBusyNotice()) return;
  ioBusy = true;
  try {
    status("読み込み中…");
    const { data, times } = await readFolder(root);
    await mapReady;
    // ここから先は await しない（全部そろってから一度に入れ替える）
    fileTimes = times;
    Object.assign(state, data, {
      root,
      dirtyDetails: new Set(),
      cruiseDirty: new Set(),
      newCruises: new Set(),
      portsDirty: false,
      reviewDirty: false,
      retiredDirty: false,
      placesDirty: false,
      claudeDirty: false,
      edit: null,
      jsonEdit: null, // 読み込む前の内容で反映しないように閉じる
      prevView: null,
    });
    lineHistory.length = 0;
    toggleAddMode(false, true);
    recompute();
    $("reload").disabled = false;
    status(`乗り場 ${state.ports.length} 件・航路 ${state.details.size} 件・周遊船 ${state.cruises.size} 件を読み込みました（${new Date().toLocaleTimeString("ja-JP")}）`);
    return true;
  } catch (e) {
    status("読み込めませんでした");
    throw e;
  } finally {
    ioBusy = false;
  }
}

/** 未保存の変更を捨ててよいか確かめる（なければ聞かない） */
function confirmDiscard() {
  const n = dirtyCount();
  return !n || confirm(`保存していない変更（${n} ファイル）を捨てて読み込み直しますか？`);
}

/** 周遊船と乗り場から作り直した geojson/seaRoute_cruise.geojson の本文。読み込んだとき（前に書いたとき）と同じなら null（ファイルがなく、周遊船も 0 件のときも null） */
function cruiseGeojsonToWrite() {
  if (!state.root) return null;
  if (state.cruiseGeojsonText === null && !state.cruises.size) return null;
  const byId = portById();
  const { text } = CruiseCore.buildCruiseGeojson(state.cruises, (id) => byId.get(id)?.coord);
  return CruiseCore.sameText(text, state.cruiseGeojsonText) ? null : text;
}

function dirtyCount() {
  return state.dirtyDetails.size + state.layers.filter((l) => l.dirty).length + (state.portsDirty ? 1 : 0) + (state.reviewDirty ? 1 : 0) + (state.retiredDirty ? 1 : 0) + (state.placesDirty ? 1 : 0) + (state.claudeDirty ? 1 : 0)
    + state.cruiseDirty.size + (cruiseGeojsonToWrite() === null ? 0 : 1);
}

/** 編集欄で入力中の欄を確定する。欄の変更は change（フォーカスが外れたとき）で state に入るため、保存の前に外す */
function commitFocusedField() {
  const el = document.activeElement;
  if (!el || !$("panel").contains(el)) return;
  const selector = focusSelector(el);
  el.blur();
  // 続けて入力できるようにフォーカスを戻す（描き直されていたら、新しい同じ欄に）
  (el.isConnected ? el : selector && $("panel").querySelector(selector))?.focus();
}

/** 保存するファイルの一覧 { dir, name, make, clean }。make() は今の内容の本文、clean() は未保存の印を消す */
async function filesToWrite() {
  const files = [];
  const add = (dir, name, make, clean) => files.push({ dir, name, make, clean });
  const jsonText = (v) => `${JSON.stringify(v, null, 2)}\n`;
  const portsDir = await state.root.getDirectoryHandle("ports");
  if (state.portsDirty) add(portsDir, "ports.geojson", () => C.serializePorts(state.ports), () => (state.portsDirty = false));
  if (state.reviewDirty) add(portsDir, "review-state.json", () => jsonText(state.review), () => (state.reviewDirty = false));
  if (state.retiredDirty) add(portsDir, "retired.json", () => jsonText(state.retired), () => (state.retiredDirty = false));
  if (state.placesDirty) add(portsDir, "places.json", () => C.serializePlaces(state.places), () => (state.placesDirty = false));
  if (state.claudeDirty) add(await claudeReviewDir(state.root, true), "replies.json", () => jsonText(state.claudeReplies), () => (state.claudeDirty = false));
  const detailsDir = await state.root.getDirectoryHandle("details");
  for (const key of state.dirtyDetails) {
    const [layer, routeId] = key.split("/");
    add(await detailsDir.getDirectoryHandle(layer), `${routeId}.json`, () => jsonText(state.details.get(key)), () => state.dirtyDetails.delete(key));
  }
  if (state.cruiseDirty.size) {
    const cruiseDir = await detailsDir.getDirectoryHandle("seaRoute_cruise", { create: true });
    for (const cruiseId of state.cruiseDirty) add(cruiseDir, `${cruiseId}.json`, () => jsonText(state.cruises.get(cruiseId)), () => state.cruiseDirty.delete(cruiseId));
  }
  const geojsonDir = await state.root.getDirectoryHandle("geojson");
  for (const l of state.layers.filter((x) => x.dirty)) add(geojsonDir, `${l.layer}.geojson`, () => l.lines.join(l.eol), () => (l.dirty = false));
  return { files, geojsonDir };
}

/** 上書きの確認の文言。changed は読み込んだあとに変更されたファイル、exists は新しく作るはずが既にあるファイル */
function conflictMessage(changed, exists) {
  return [
    changed.length ? `読み込んだあとに、ほかで変更されたファイルがあります：\n${changed.join("\n")}` : "",
    exists.length ? `新しく作るファイルと同じ名前のファイルが、既にあります（読み込んだあとに、ほかで作られたもの）：\n${exists.join("\n")}` : "",
    "上書きすると、ほかで書かれた内容は消えます。上書きしますか？\n（キャンセルして「再読み込み」すると最新を読めますが、このツールの未保存の変更は消えます）",
  ].filter(Boolean).join("\n\n");
}

async function save() {
  commitFocusedField();
  if (ioBusyNotice()) return;
  if (!state.root || !dirtyCount()) return;
  ioBusy = true;
  try {
    // 書くファイルと本文を先に集め、ほかで変更されたものがあれば確かめてから書く
    const { files, geojsonDir } = await filesToWrite();
    const writes = files.map((f) => ({ ...f, text: f.make() }));
    // 周遊船の点は、周遊船か乗り場の位置が変わって中身が変わるときだけ作り直す（build-cruise-geojson.mjs と同じ LF の本文）
    const cruiseText = cruiseGeojsonToWrite();
    if (cruiseText !== null) writes.push({ dir: geojsonDir, name: "seaRoute_cruise.geojson", text: cruiseText, make: () => cruiseText, clean: () => (state.cruiseGeojsonText = cruiseText) });
    const found = { changed: [], exists: [] };
    for (const { dir, name } of writes) {
      const kind = await changedOutside(dir, name);
      if (kind) found[kind].push(fileKey(dir, name));
    }
    if ((found.changed.length || found.exists.length) && !confirm(conflictMessage(found.changed, found.exists))) {
      status("保存を中止しました（ほかで変更されたファイルがあるため）");
      return;
    }
    for (const { dir, name, text, make, clean } of writes) {
      await writeText(dir, name, text);
      // 書いている間にまた変えたものは、書いた本文と違うので未保存のまま残す
      if (make() === text) clean();
    }
    const problems = cruiseProblemCount();
    status(`${writes.length} ファイルを保存しました${dirtyCount() ? "（保存中に変えた分は未保存です）" : ""}${problems ? `（周遊船の問題 ${problems} 件。周遊船タブの「問題あり」で確認）` : ""}`);
  } catch (e) {
    console.error(e);
    alert(`保存に失敗：${e.message}`);
  } finally {
    ioBusy = false;
    updateSaveButton();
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
