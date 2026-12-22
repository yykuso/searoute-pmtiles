// ---------------- 航路の詳細データ ----------------

function lineRows(layer, routeId, lineIndex) {
  return routeFeatures(layer, routeId).map((f) =>
    `<li><span>line ${f.properties.lineId}：${esc(f.properties.portName1)} → ${esc(f.properties.portName2)}</span>
      <button data-act="focus" data-line="${f.lineIndex}" class="${f.lineIndex === lineIndex ? "on" : ""}">表示</button>
      <button data-act="flip" data-line="${f.lineIndex}">向きを反転</button>
      <button data-act="editLine" data-line="${f.lineIndex}" class="${isEditing(layer, f.lineIndex) ? "on" : ""}">${isEditing(layer, f.lineIndex) ? "編集を終わる" : "形を編集"}</button>
      ${lineFieldSelects(f)}</li>`).join("")
    || closedFeatures(layer, routeId).map((f) => `<li class="muted">廃止した線 line ${f.properties.lineId}：${esc(f.properties.portName1)} → ${esc(f.properties.portName2)}（${esc(layer)}_closed.geojson・表示のみ）</li>`).join("")
    || "<li class='muted'>線がありません</li>";
}

/** 線ごとに変えられる項目（便数・車など）の選択欄 */
function lineFieldSelects(f) {
  const select = (field, label, options) => {
    const id = `lf-${f.lineIndex}-${field}`;
    return `<label>${label} <select id="${id}" data-line="${f.lineIndex}" data-line-field="${field}">${options.map(([v, l]) => opt(v, l, f.properties[field])).join("")}</select></label>`;
  };
  return `<div class="lineFields">${select("freq", "便数", [["", "－"], [1, "1"], [2, "2"], [3, "3"]])}${select("car", "車", LINE_CARRY)}${select("bike", "バイク", LINE_CARRY)}${select("bicycle", "自転車", LINE_CARRY)}${select("note", "運航", [["", "通常"], ["season", "季節"], ["suspend", "運休"]])}</div>`;
}

/** 線 1 本だけの項目を変え、詳細は線をまとめた値にそろえる */
function setLineField(layer, routeId, lineIndex, field, value) {
  const key = C.routeKey(layer, routeId);
  const l = state.layers.find((x) => x.layer === layer);
  const f = routeFeatures(layer, routeId).find((x) => x.lineIndex === lineIndex);
  if (!f) return;
  writeLineProperty(l, f, field, value);
  const d = state.details.get(key);
  const summary = C.summarizeLines(routeFeatures(layer, routeId), field);
  if (d && (d[field] ?? "") !== (summary ?? "")) {
    state.details.set(key, C.setDetailField(d, field, summary));
    markDetailDirty(key);
  } else recompute();
}

/** details の項目を変えて保存対象にする。redraw=false ならパネルを描き直さない（入力中のフォーカスを保つ） */
function setDetail(key, field, value, redraw = true) {
  const jsonWasOpen = !!state.jsonEdit; // 開いたままだと古い内容で反映してしまうので閉じる
  state.jsonEdit = null;
  state.details.set(key, C.setDetailField(state.details.get(key), field, value));
  if (C.LINE_SYNC_FIELDS.includes(field)) setLinesField(key, field, value);
  if (redraw) { markDetailDirty(key); return; }
  state.dirtyDetails.add(key);
  state.routeItems = C.computeRouteItems({ layers: state.layers, details: state.details, urlReport: state.urlReport, today: today(), staleDays: Number($("stale").value) });
  renderTabs();
  renderList();
  updateSaveButton();
  if (jsonWasOpen) renderPanel();
}
/** 航路の全ての線（geojson の行）の項目を書き換える。地図の表示は geojson から作られるため */
function setLinesField(key, field, value) {
  const [layer, routeId] = key.split("/");
  const l = state.layers.find((x) => x.layer === layer);
  const features = routeFeatures(layer, routeId);
  // 線ごとに値を変えている項目は線をさわらない（「線」の欄で 1 本ずつ直す）
  if (C.lineFieldVaries(features, field)) return;
  for (const f of features) writeLineProperty(l, f, field, value);
}
function writeLineProperty(l, f, field, value) {
  const next = C.setLineProperty(l.lines[f.lineIndex], field, value);
  if (next === l.lines[f.lineIndex]) return;
  l.lines[f.lineIndex] = next;
  // 形の編集を Ctrl+Z で戻しても、この項目の変更は消えないようにする
  for (const h of lineHistory) if (h.layer === l.layer && h.lineIndex === f.lineIndex) h.line = C.setLineProperty(h.line, field, value);
  if (value === "" || value == null) delete f.properties[field]; else f.properties[field] = value;
  l.dirty = true;
}
// パネルの表示が変わる項目だけ描き直す
const REDRAW_FIELDS = new Set(["businessName", "routeName", "url", "status"]);

const opt = (value, label, current) => `<option value="${esc(value)}" ${String(current ?? "") === String(value) ? "selected" : ""}>${esc(label)}</option>`;
const CARRY = [["", "未設定"], [0, "不可"], [1, "可"]];
const LINE_CARRY = [["", "－"], [0, "不可"], [1, "可"]];

function detailForm(key, d) {
  const text = (field, label, ph = "") =>
    `<div class="row"><label>${label}</label><input data-field="${field}" value="${esc(d[field] ?? "")}" placeholder="${esc(ph)}"></div>`;
  const select = (field, label, options, kind = "text") =>
    `<div class="row"><label>${label}</label><select data-field="${field}" data-kind="${kind}">${options.map(([v, l]) => opt(v, l, d[field])).join("")}</select></div>`;
  const [layer, routeId] = key.split("/");
  const bbox = C.computeBbox(routeFeatures(layer, routeId));
  const bboxBad = bbox && (!Array.isArray(d.bbox) || d.bbox.some((v, i) => Math.abs(v - bbox[i]) > 1e-9));
  const urlResult = state.urlReport?.results?.find((r) => String(r.layer).replace(/^details\//, "") === layer && String(r.routeId) === String(routeId));
  const urlNote = urlResult && urlResult.url === d.url
    ? `<div class="row"><label></label><span style="${urlResult.ok ? "color:#6b7280" : "color:#b45309"}">URL チェック（${esc(state.urlReport.generatedAt?.slice(0, 10) ?? "")}）：${urlResult.ok ? "OK" : `届かない ${esc(urlResult.status ?? urlResult.error ?? "")}`}</span></div>`
    : "";
  const diffs = C.lineDiffs(routeFeatures(layer, routeId), d);
  const show = (v) => (v === null ? "なし" : String(v));
  const varied = diffs.filter((x) => C.lineFieldVaries(routeFeatures(layer, routeId), x.field));
  const nameDiff = diffs.some((x) => !C.LINE_SUMMARY_FIELDS.includes(x.field));
  const diffNote = diffs.length
    ? `<div style="color:${nameDiff ? "#b45309" : "#6b7280"};margin:4px 0">${nameDiff ? "名前が線と違う" : "確認：詳細が線のまとめと合わない。意図した違いならこのままでよい"}（地図は線、一覧は詳細の値で表示される）：
        <ul style="margin:2px 0;padding-left:18px">${diffs.map((x) => `<li>${esc(x.field)}：詳細 ${esc(show(x.detail))} ／ 線 ${esc(x.lines.map(show).join(", "))}</li>`).join("")}</ul>
        <div class="actions" style="margin-top:2px">${varied.length < diffs.length ? `<button data-act="syncToLines">線を詳細に合わせる</button>` : ""}${diffs.every((x) => x.expected !== undefined) ? `<button data-act="syncToDetail">詳細を線に合わせる</button>` : ""}</div>
        ${varied.length ? `<div class="muted">線ごとに値が違う項目は、詳細を線のまとめにする（${varied.map((x) => `${esc(x.field)}：${esc(show(x.expected))}`).join("、")}）。線の値は下の「線」で 1 本ずつ変える</div>` : ""}</div>`
    : "";
  return `<h2>詳細</h2>
    ${diffNote}
    ${text("businessName", "事業者名")}
    ${text("routeName", "航路名", "例：師崎～日間賀島")}
    <div class="row"><label>URL</label><input data-field="url" value="${esc(d.url ?? "")}">${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">開く</a>` : ""}</div>
    ${urlNote}
    ${text("info", "情報", "愛称・補足など（地図に出る）")}
    ${select("note", "運航状態", [["", "通常"], ["season", "季節運航"], ["suspend", "運休"]])}
    ${select("freq", "便数", [[1, "1（少ない・細い線）"], [2, "2"], [3, "3（多い・太い線）"]], "num")}
    ${text("freqInfo", "運航頻度", "例：1日3往復")}
    ${select("car", "車", CARRY, "num")}
    ${select("bike", "バイク", CARRY, "num")}
    ${select("bicycle", "自転車", CARRY, "num")}
    ${text("shipName", "船名", "複数はカンマ区切り")}
    <div class="row"><label>乗船時間</label><textarea data-field="durationInfo" rows="3" placeholder="例：約25分">${esc(d.durationInfo ?? "")}</textarea></div>
    <div class="row"><label>紹介文</label><textarea data-field="description" rows="6" placeholder="空行で段落を分ける">${esc(d.description ?? "")}</textarea></div>
    <div class="row"><label>Wikipedia</label><div style="flex:1">${wikiFieldHtml("route", d.wikipedia)}</div></div>
    ${select("status", "廃止", [["", "運航中"], ["closed", "廃止"]])}
    ${d.status === "closed" || d.closedDate ? `<div class="row"><label>廃止日</label><input type="date" data-field="closedDate" value="${esc(d.closedDate ?? "")}"></div>` : ""}
    <div class="row"><label>確認日</label><input type="date" data-field="lastChecked" value="${esc(d.lastChecked ?? "")}"><button data-today="lastChecked">今日</button></div>
    ${bboxBad ? `<div class="row"><label>bbox</label><span style="flex:1;color:#b45309">線の範囲と合いません</span><button data-act="fixBbox">線から作り直す</button></div>` : ""}
    <div class="row"><label>メモ</label><textarea data-field="memo" rows="3" placeholder="申し送り・確認の覚え書き">${esc(d.memo ?? "")}</textarea></div>
    <div class="row"><label></label><span class="muted" style="font-size:11px">公開リポジトリに入るので、公開してよい内容だけ書く</span></div>
    <div class="actions"><button data-act="dupRoute">この航路を複製（線は複製しない）</button></div>
    ${jsonEditHtml(`route:${key}`, d)}`;
}

function bindDetailForm() {
  const route = routeView();
  if (!route) return;
  const key = C.routeKey(route.layer, route.routeId);
  $("panel").querySelectorAll("[data-line-field]").forEach((el) => (el.onchange = () => {
    const field = el.dataset.lineField;
    setLineField(route.layer, route.routeId, Number(el.dataset.line), field, el.value === "" || field === "note" ? el.value : Number(el.value));
  }));
  if (!state.details.has(key)) return;
  $("panel").querySelectorAll("[data-field]").forEach((el) => (el.onchange = () => {
    const v = el.value.trim();
    const field = el.dataset.field;
    setDetail(key, field, el.dataset.kind === "num" && v !== "" ? Number(v) : v, REDRAW_FIELDS.has(field));
  }));
  bindJsonEdit(`route:${key}`, () => state.details.get(key), (value) => { state.details.set(key, value); markDetailDirty(key); });
  bindWikiField("route", state.details.get(key).wikipedia, (list) => setDetail(key, "wikipedia", list, false));
  $("panel").querySelectorAll("button[data-today]").forEach((b) => (b.onclick = () => setDetail(key, b.dataset.today, today())));
}

function newDetail(layer, routeId) {
  const f = routeFeatures(layer, routeId)[0];
  const key = C.routeKey(layer, routeId);
  state.details.set(key, {
    businessName: "",
    routeName: f ? `${f.properties.portName1}～${f.properties.portName2}` : "",
    portIds: [],
    url: "",
    freq: 1,
    bbox: C.computeBbox(routeFeatures(layer, routeId)),
  });
  markDetailDirty(key);
  status(`details/${key}.json を作りました（保存で書き出します）`);
}

// ---------------- JSON で編集（航路・周遊船で共通） ----------------
// state.jsonEdit = { id, text, error }。id は "route:layer/routeId" か "cruise:cruiseId"（別の項目を開くと表示されない）

function jsonEditHtml(id, d) {
  const je = state.jsonEdit;
  if (!je || je.id !== id) return `<div class="actions"><button data-jedit="open">JSON で編集</button></div>`;
  return `<h2>JSON で編集</h2>
    <textarea id="jsonText" rows="14" spellcheck="false" style="width:100%;box-sizing:border-box;font-family:monospace;font-size:12px">${esc(je.text)}</textarea>
    ${je.error ? `<div style="color:#dc2626;margin:4px 0">${esc(je.error)}</div>` : ""}
    <div class="actions"><button data-jedit="apply">反映</button><button data-jedit="cancel">やめる</button></div>`;
}

/** 「JSON で編集」の動き。apply(value) は parseDetailJson が ok のときだけ呼ぶ（キーの順は書いたまま） */
function bindJsonEdit(id, getDetail, apply) {
  const panel = $("panel");
  panel.querySelectorAll("button[data-jedit]").forEach((b) => (b.onclick = () => {
    const act = b.dataset.jedit;
    if (act === "open") {
      state.jsonEdit = { id, text: JSON.stringify(getDetail(), null, 2), error: "" };
      renderPanel();
    } else if (act === "cancel") {
      state.jsonEdit = null;
      renderPanel();
    } else if (act === "apply") {
      const text = $("jsonText").value;
      const r = C.parseDetailJson(text);
      if (r.ok) {
        // 反映前の試し：画面や再計算が壊れる形なら、何も変えずにエラーを出す
        try {
          const bad = C.detailShapeError(r.value) || (id.startsWith("cruise:") ? CruiseCore.shapeError(r.value) : "");
          if (bad) throw new Error(bad);
          C.routePortIds(r.value);
          if (id.startsWith("cruise:")) CruiseCore.validateCruise(id.slice(7), r.value, portById());
        } catch (e) { r.ok = false; r.error = `反映できません：${e.message}`; }
      }
      if (!r.ok) { state.jsonEdit = { id, text, error: r.error }; renderPanel(); return; }
      state.jsonEdit = null;
      apply(r.value);
    }
  }));
  if ($("jsonText")) $("jsonText").oninput = (e) => { state.jsonEdit.text = e.target.value; };
}

/** 複製した details：確認日を今日にし、廃止の印は外す（既存キーの位置は保つ） */
function duplicateDetail(d, setField) {
  let copy = structuredClone(d);
  copy = setField(copy, "lastChecked", today());
  copy = setField(copy, "status", "");
  copy = setField(copy, "closedDate", "");
  return copy;
}

/** 航路の details だけを複製して新しい ID にする（線は複製しない） */
function duplicateRoute(layer, routeId) {
  if (editBusy()) return;
  const src = state.details.get(C.routeKey(layer, routeId));
  if (!src) return;
  const ids = [];
  for (const k of state.details.keys()) ids.push(k.split("/")[1]);
  for (const l of state.layers) for (const f of l.features) ids.push(f.properties.routeId);
  for (const f of state.closed ?? []) ids.push(f.properties.routeId);
  let newId;
  try { newId = C.nextRouteId(ids, routeId); } catch (e) { alert(e.message); return; }
  const key = C.routeKey(layer, newId);
  state.details.set(key, duplicateDetail(src, C.setDetailField));
  state.dirtyDetails.add(key);
  recompute();
  selectRoute(layer, newId);
  status(`details/${key}.json を作りました（${layer} / ${routeId} の複製。線はありません。保存で書き出します）`);
}
