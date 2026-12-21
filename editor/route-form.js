// ---------------- 航路の詳細データ ----------------

function lineRows(layer, routeId, lineIndex) {
  return routeFeatures(layer, routeId).map((f) =>
    `<li><span>line ${f.properties.lineId}：${esc(f.properties.portName1)} → ${esc(f.properties.portName2)}</span>
      <button data-act="focus" data-line="${f.lineIndex}" class="${f.lineIndex === lineIndex ? "on" : ""}">表示</button>
      <button data-act="flip" data-line="${f.lineIndex}">向きを反転</button>
      <button data-act="editLine" data-line="${f.lineIndex}" class="${isEditing(layer, f.lineIndex) ? "on" : ""}">${isEditing(layer, f.lineIndex) ? "編集を終わる" : "形を編集"}</button></li>`).join("")
    || closedFeatures(layer, routeId).map((f) => `<li class="muted">廃止した線 line ${f.properties.lineId}：${esc(f.properties.portName1)} → ${esc(f.properties.portName2)}（${esc(layer)}_closed.geojson・表示のみ）</li>`).join("")
    || "<li class='muted'>線がありません</li>";
}

/** details の項目を変えて保存対象にする。redraw=false ならパネルを描き直さない（入力中のフォーカスを保つ） */
function setDetail(key, field, value, redraw = true) {
  state.details.set(key, C.setDetailField(state.details.get(key), field, value));
  if (C.LINE_SYNC_FIELDS.includes(field)) setLinesField(key, field, value);
  if (redraw) { markDetailDirty(key); return; }
  state.dirtyDetails.add(key);
  state.routeItems = C.computeRouteItems({ layers: state.layers, details: state.details, urlReport: state.urlReport, today: today(), staleDays: Number($("stale").value) });
  renderTabs();
  renderList();
  updateSaveButton();
}
/** 航路の全ての線（geojson の行）の項目を書き換える。地図の表示は geojson から作られるため */
function setLinesField(key, field, value) {
  const [layer, routeId] = key.split("/");
  const l = state.layers.find((x) => x.layer === layer);
  const features = routeFeatures(layer, routeId);
  // 区間ごとに太さを変えている航路の freq は線をさわらない（QGIS で直す）
  if (field === "freq" && new Set(features.map((f) => f.properties.freq)).size > 1) return;
  for (const f of features) {
    const next = C.setLineProperty(l.lines[f.lineIndex], field, value);
    if (next === l.lines[f.lineIndex]) continue;
    l.lines[f.lineIndex] = next;
    if (value === "" || value == null) delete f.properties[field]; else f.properties[field] = value;
    l.dirty = true;
  }
}
// パネルの表示が変わる項目だけ描き直す
const REDRAW_FIELDS = new Set(["businessName", "routeName", "url", "status"]);

const opt = (value, label, current) => `<option value="${esc(value)}" ${String(current ?? "") === String(value) ? "selected" : ""}>${esc(label)}</option>`;
const CARRY = [["", "未設定"], [0, "不可"], [1, "可"]];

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
  const diffNote = diffs.length
    ? `<div style="color:#b45309;margin:4px 0">地図の線と違う項目（地図は線、一覧は詳細の値で表示される）：
        <ul style="margin:2px 0;padding-left:18px">${diffs.map((x) => `<li>${esc(x.field)}：詳細 ${esc(show(x.detail))} ／ 線 ${esc(x.lines.map(show).join(", "))}</li>`).join("")}</ul>
        <div class="actions" style="margin-top:2px">${diffs.some((x) => !(x.field === "freq" && x.lines.length > 1)) ? `<button data-act="syncToLines">線を詳細に合わせる</button>` : ""}${diffs.every((x) => x.expected !== undefined) ? `<button data-act="syncToDetail">詳細を線に合わせる</button>` : ""}</div>
        ${diffs.some((x) => x.field === "freq" && x.lines.length > 1) ? `<div class="muted">freq は区間ごとに線の太さが違うので、詳細は線の最大値（${diffs.find((x) => x.field === "freq").expected}）にする</div>` : ""}</div>`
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
    ${bboxBad ? `<div class="row"><label>bbox</label><span style="flex:1;color:#b45309">線の範囲と合いません</span><button data-act="fixBbox">線から作り直す</button></div>` : ""}`;
}

function bindDetailForm() {
  const route = routeView();
  if (!route) return;
  const key = C.routeKey(route.layer, route.routeId);
  if (!state.details.has(key)) return;
  $("panel").querySelectorAll("[data-field]").forEach((el) => (el.onchange = () => {
    const v = el.value.trim();
    const field = el.dataset.field;
    setDetail(key, field, el.dataset.kind === "num" && v !== "" ? Number(v) : v, REDRAW_FIELDS.has(field));
  }));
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
