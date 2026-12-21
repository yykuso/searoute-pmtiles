// ---------------- 地名 ----------------

const placeById = (placeId) => state.places.find((pl) => pl.placeId === placeId);
function placeLabel(placeId) {
  if (!placeId) return "地名なし";
  const pl = placeById(placeId);
  return pl ? `${pl.name}（${pl.kind === "island" ? "島" : "まち"}）` : "未登録の地名 ID";
}

function selectPlace(placeId) {
  state.placeId = placeId;
  state.portId = null;
  state.route = null;
  const coords = state.ports.filter((p) => p.placeId === placeId).map((p) => p.coord);
  if (coords.length) fitTo(coords, 15);
  renderPanel();
  refreshMap();
}

function placeSection() {
  const pl = placeById(state.placeId);
  if (!pl) return `<p>地名がありません：${esc(state.placeId)}</p>`;
  const ports = state.ports.filter((p) => p.placeId === pl.placeId);
  return `<h2>地名 ${esc(pl.placeId)}</h2>
    <div class="row"><label>名前</label><input id="plName" value="${esc(pl.name)}"></div>
    <div class="row"><label>種別</label><select id="plKind"><option value="island" ${pl.kind === "island" ? "selected" : ""}>島</option><option value="town" ${pl.kind === "town" ? "selected" : ""}>まち</option></select></div>
    <div class="row"><label>地域</label><span>${esc(pl.region)}</span></div>
    <div class="row"><label>港一覧</label><label><input type="checkbox" id="plPage" ${pl.page ? "checked" : ""}> 載せる</label></div>
    <div class="muted">ページの URL：/port/${esc(pl.placeId)}/（公開後は ID を変えない）。港ページは航路が 2 本以上の地名と、港一覧に載せる地名に作る</div>
    <h2>乗り場（${ports.length}）</h2>
    <ul class="ports">${ports.map((p) => `<li><span>${esc(p.portId)} ${esc(p.name)} <span class="src src-${p.source}">${p.source}</span></span><button data-act="pick" data-id="${esc(p.portId)}">編集</button></li>`).join("") || "<li class='muted'>なし</li>"}</ul>
    <div class="actions"><button id="plRename">ID を変更</button>${ports.length ? "" : `<button id="plDel">この地名を削除</button>`}</div>`;
}

function bindPlaceSection() {
  const pl = state.placeId && placeById(state.placeId);
  if (!pl || !$("plName")) return;
  $("plName").onchange = (e) => { pl.name = e.target.value.trim() || pl.name; markPlacesDirty(); };
  $("plKind").onchange = (e) => { pl.kind = e.target.value; markPlacesDirty(); };
  $("plPage").onchange = (e) => {
    if (e.target.checked) pl.page = true; else delete pl.page;
    markPlacesDirty();
    renderList();
  };
  $("plRename").onclick = () => {
    const next = prompt(`新しい地名 ID（末尾は -${C.regionSlug(pl.region)}）`, pl.placeId)?.trim();
    if (!next || next === pl.placeId) return;
    if (!C.isValidPlaceId(next, pl.region)) { alert("小文字英数字とハイフンで、末尾を地域にしてください"); return; }
    if (placeById(next)) { alert("その ID は既にあります"); return; }
    for (const p of state.ports) if (p.placeId === pl.placeId) p.placeId = next;
    pl.placeId = next;
    state.placeId = next;
    state.portsDirty = true;
    markPlacesDirty();
  };
  if ($("plDel")) $("plDel").onclick = () => {
    if (!confirm(`地名 ${pl.name}（${pl.placeId}）を削除しますか？`)) return;
    state.places = state.places.filter((x) => x !== pl);
    state.placeId = null;
    markPlacesDirty();
  };
}

/** 新しい地名を登録する。名前・種別・ローマ字を聞いて ID を作る */
function createPlace(region, defaultName) {
  const name = prompt("地名（島名かまちの名前。例：日間賀島、函館）", defaultName ?? "")?.trim();
  if (!name) return null;
  const kind = confirm(`「${name}」は島ですか？（OK＝島 / キャンセル＝まち）`) ? "island" : "town";
  const slug = prompt(`ローマ字（例 himakajima）。ID は「ローマ字-${C.regionSlug(region)}」になります`)?.trim().toLowerCase();
  if (!slug) return null;
  const placeId = `${slug}-${C.regionSlug(region)}`;
  if (!C.isValidPlaceId(placeId, region)) { alert("ローマ字は小文字英数字とハイフンで入力してください"); return null; }
  if (placeById(placeId)) { alert(`${placeId} は既にあります。既存の地名を選んでください`); return null; }
  const place = { placeId, name, kind, region };
  state.places.push(place);
  state.placesDirty = true;
  status(`地名 ${name}（${placeId}）を登録しました`);
  return place;
}

function markPlacesDirty() { state.placesDirty = true; recompute(); }

function selectPort(portId) {
  state.portId = portId;
  renderPanel();
  refreshMap();
}

function flipLine(layer, lineIndex) {
  const l = state.layers.find((x) => x.layer === layer);
  const f = l.features.find((x) => x.lineIndex === lineIndex);
  const line = l.lines[lineIndex];
  const comma = line.endsWith(",");
  const next = C.reverseFeatureLine(line);
  lineHistory.push({ layer, lineIndex, line });
  const parsed = JSON.parse(comma ? next.slice(0, -1) : next);
  l.lines[lineIndex] = next;
  f.geometry = parsed.geometry;
  l.dirty = true;
  if (state.edit && isEditing(layer, lineIndex)) loadEditParts();
  status(`line ${f.properties.lineId} の向きを反転しました`);
  recompute();
}
