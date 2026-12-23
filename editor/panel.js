// ---------------- 詳細パネル ----------------

function renderPanel() {
  const panel = $("panel");
  if (!state.root) { panel.innerHTML = ""; return; }
  const view = state.view;
  // 一覧で選んだ行が、いま開いているものと同じときだけ、確認の理由とボタンを出す
  const found = currentItem();
  const item = found && sameView(viewOfItem(found), view) ? found : null;
  const claude = item?.type === "claude" ? item.claude : null;
  let html = `${claude ? claudeSection(claude) : ""}${viewHead(view)}`;
  // 周遊船の問題は編集欄の上（cruiseSection）に出すので、ここでは確認日だけ
  const reasons = item?.type === "cruise" ? item.reasons.filter((r) => !item.problems.includes(r)) : claude ? [] : item?.reasons ?? [];
  if (item && reasons.length) html += `<div class="r" style="color:#b45309">${esc([item.type === "endpoint" ? itemTitle(item) : "", ...reasons].filter(Boolean).join(" / "))}</div>`;
  if (view) html += viewSection(view);
  else if (!claude) {
    html += `<p class="muted">左の一覧から項目を選んでください。地図上の乗り場をクリックすると編集、右クリックで乗り場を追加します。</p>`;
    if (state.main === "cruises") html += `<div class="actions">${newCruiseButton()}</div>`;
  }
  if (item && (item.type === "route" || item.type === "cruise")) {
    html += `<div class="actions">
      <button id="${item.type === "route" ? "rvRoute" : "rvCruise"}" class="primary">確認日を今日にして次へ</button>
      <button id="nx">次へ</button></div>`;
  } else if (item && !claude) {
    html += `<div class="actions">
      <button id="rv" class="primary">${item.reviewed ? "確認済みを取り消す" : "確認済みにして次へ"}</button>
      <button id="nx">次へ</button></div>`;
  }
  // 描き直しでフォーカスが外れないようにする（Tab で次の欄へ進めるように）
  const active = document.activeElement;
  const focusSel = panel.contains(active) ? focusSelector(active) : null;
  const scroll = panel.scrollTop;
  panel.innerHTML = html;
  bindPanel(item);
  bindClaudeSection(claude);
  if ($("back")) $("back").onclick = (e) => { e.preventDefault(); if (openView(state.prevView)) fitView(state.view); };
  panel.scrollTop = scroll;
  if (focusSel) panel.querySelector(focusSel)?.focus();
}

/** 描き直したあとに同じ欄を探すためのセレクター（探せない欄は null） */
const focusSelector = (el) => (el.id ? `#${el.id}` : el.dataset.field ? `[data-field="${el.dataset.field}"]` : null);

/** 編集欄の先頭：種類の色帯・名前・ID・「← … に戻る」 */
function viewHead(view) {
  const back = state.prevView ? `<a id="back" href="#">← ${esc(viewLabel(state.prevView))} に戻る</a>` : "";
  if (!view) return back ? `<div class="viewHead">${back}</div>` : "";
  let name = "";
  let id = "";
  if (view.kind === "route") {
    const d = state.details.get(C.routeKey(view.layer, view.routeId));
    name = d ? `${d.businessName ?? ""} ${d.routeName ?? ""}`.trim() : "（詳細データなし）";
    id = `${view.layer} / ${view.routeId}`;
  } else if (view.kind === "cruise") {
    const d = state.cruises.get(view.cruiseId);
    name = d ? `${d.businessName ?? ""} ${d.cruiseName ?? ""}`.trim() : "（詳細データなし）";
    id = view.cruiseId;
  } else if (view.kind === "port") {
    name = portById().get(view.portId)?.name ?? "（ない乗り場）";
    id = view.portId;
  } else {
    name = placeById(view.placeId)?.name ?? "（ない地名）";
    id = view.placeId;
  }
  return `<div class="viewHead">
    <div class="kindBar" style="background:${KIND_COLORS[view.kind]}">${KIND_NAMES[view.kind]}</div>
    <div class="viewName"><b>${esc(name)}</b> <span class="muted">${esc(id)}</span></div>
    ${back}</div>`;
}

/** 種類ごとの編集欄 */
function viewSection(view) {
  if (view.kind === "route") return routeSection();
  if (view.kind === "cruise") return cruiseSection();
  if (view.kind === "port") return portSection();
  return placeSection();
}

function routeSection() {
  const { layer, routeId, lineIndex } = routeView();
  const key = C.routeKey(layer, routeId);
  const d = state.details.get(key);
  if (!d) return `<p>詳細データがありません：details/${esc(key)}.json</p>
    <div class="actions"><button data-act="newDetail">詳細データを作る</button></div>
    <h2>線</h2><ul class="ports">${lineRows(layer, routeId, lineIndex)}</ul>`;
  const byId = portById();
  const rows = (d.portIds ?? []).map((id, n) => {
    const p = byId.get(id);
    return `<li><span>${esc(id)} ${esc(p?.name ?? "（不明）")} ${p ? `<span class="src src-${p.source}">${p.source}</span>` : ""}</span>
      <button data-act="up" data-n="${n}" ${n === 0 ? "disabled" : ""}>↑</button>
      <button data-act="down" data-n="${n}" ${n === d.portIds.length - 1 ? "disabled" : ""}>↓</button>
      <button data-act="pick" data-id="${esc(id)}">編集</button>
      <button data-act="rm" data-n="${n}">外す</button></li>`;
  }).join("");
  const altRows = (d.altPorts ?? []).map((a, n) => {
    const p = byId.get(a.portId);
    return `<li><span style="flex:none">${esc(a.portId)} ${esc(p?.name ?? "（不明）")}</span>
      <input class="note" data-alt="${n}" value="${esc(a.note ?? "")}" placeholder="条件（例：荒天時はこちらに発着）">
      <button data-act="pick" data-id="${esc(a.portId)}">編集</button>
      <button data-act="rmAlt" data-n="${n}">外す</button></li>`;
  }).join("");
  const addButton = (mode, label) =>
    `<button data-mode="${mode}" class="${state.addMode === mode ? "on" : ""}">${state.addMode === mode ? "追加モード中（Esc で終了）" : label}</button>`;
  const lines = lineRows(layer, routeId, lineIndex);
  return `${detailForm(key, d)}
    <h2>主な港（portIds）</h2><ul class="ports">${rows || "<li class='muted'>なし</li>"}</ul>
    <div class="actions">${addButton("main", "地図の乗り場をクリックして追加")}</div>
    <h2>条件付きの港（altPorts）</h2>
    <div class="muted">荒天時・季節・一部の便だけ使う港など。条件は自由に書く。</div>
    <ul class="ports">${altRows || "<li class='muted'>なし</li>"}</ul>
    <div class="actions">${addButton("alt", "地図の乗り場をクリックして条件付きで追加")}</div>
    <h2>線</h2><ul class="ports">${lines}</ul>${lineEditHelp()}`;
}

function portSection() {
  const p = portById().get(state.view.portId);
  if (!p) return `<p>乗り場がありません：${esc(state.view.portId)}</p>`;
  const users = routesUsing(p.portId);
  const cruises = cruisesUsing(p.portId);
  return `<div class="row"><label>名前</label><input id="pName" value="${esc(p.name)}"></div>
    <div class="row"><label>出典</label><select id="pSource">${["own", "draft"].map((s) => `<option ${s === p.source ? "selected" : ""}>${s}</option>`).join("")}</select></div>
    <div class="row"><label>地名</label><input id="pPlace" list="placeOptions" value="${esc(p.placeId ?? "")}" placeholder="地名 ID を選ぶ（例 himakajima-aichi）"></div>
    <datalist id="placeOptions">${state.places.map((pl) => `<option value="${esc(pl.placeId)}">${esc(pl.name)}</option>`).join("")}</datalist>
    <div class="row"><label></label><span class="muted" style="flex:1">${esc(placeLabel(p.placeId))}</span>
      ${p.placeId && placeById(p.placeId) ? `<button id="pOpenPlace">地名を開く</button>` : ""}<button id="pNewPlace">新しい地名</button></div>
    <div class="row"><label>乗り場の案内</label><textarea id="pGuide" rows="2" placeholder="分かりにくい乗り場だけ。例：漁協の裏の岸壁。待合所はなし">${esc(p.guide ?? "")}</textarea></div>
    <div class="row"><label>補足</label><input id="pInfo" value="${esc(p.info ?? "")}" placeholder="同名の乗り場の区別など（内部用）"></div>
    <div class="muted">位置：${p.coord[1].toFixed(6)}, ${p.coord[0].toFixed(6)}（緑の印をドラッグで移動すると own になります）</div>
    <h2>使っている航路・周遊船（${users.length + cruises.length}）</h2>
    <ul class="ports">${users.map((u) => `<li><span>${esc(u.layer)} ${u.routeId} ${esc(u.businessName)} ${esc(u.routeName)}${u.alt ? `（条件付き：${esc(u.alt.note || "未記入")}）` : ""}</span><button data-act="route" data-layer="${esc(u.layer)}" data-route="${u.routeId}">開く</button></li>`).join("")}${cruises.map((c) => `<li><span>周遊船 ${esc(c.cruiseId)} ${esc(c.businessName)} ${esc(c.cruiseName)}</span><button data-act="cruise" data-cruise="${esc(c.cruiseId)}">開く</button></li>`).join("")}${users.length + cruises.length ? "" : "<li class='muted'>なし</li>"}</ul>
    <div class="actions"><button id="pZoom">ここへ移動</button><button id="pNewCruise">この乗り場で新しい周遊船</button>${users.length + cruises.length ? "" : `<button id="pDel">この乗り場を削除</button>`}</div>`;
}

function bindPanel(item) {
  const panel = $("panel");
  bindPlaceSection();
  panel.querySelectorAll("button[data-act]").forEach((b) => (b.onclick = () => panelAction(b.dataset)));
  panel.querySelectorAll("button[data-mode]").forEach((b) => (b.onclick = () => toggleAddMode(state.addMode === b.dataset.mode ? false : b.dataset.mode)));
  panel.querySelectorAll("input[data-alt]").forEach((input) => (input.onchange = () => {
    const key = C.routeKey(routeView().layer, routeView().routeId);
    const a = state.details.get(key).altPorts[Number(input.dataset.alt)];
    const v = input.value.trim();
    if (v) a.note = v; else delete a.note;
    markDetailDirty(key);
  }));
  if ($("rv")) $("rv").onclick = () => { const was = item.reviewed; setReviewed(item.key, !was); if (!was) selectNext(); };
  if ($("nx")) $("nx").onclick = selectNext;
  if ($("rvRoute")) $("rvRoute").onclick = () => { setDetail(C.routeKey(item.layer, item.routeId), "lastChecked", today()); selectNext(); };
  if ($("rvCruise")) $("rvCruise").onclick = () => { setCruise(item.cruiseId, "lastChecked", today()); selectNext(); };
  bindDetailForm();
  bindCruiseForm();
  const p = state.view?.kind === "port" && portById().get(state.view.portId);
  if (p) {
    $("pName").onchange = (e) => { p.name = e.target.value.trim() || p.name; markPortsDirty(); };
    $("pSource").onchange = (e) => { p.source = e.target.value; markPortsDirty(); };
    $("pPlace").onchange = (e) => {
      const v = e.target.value.trim();
      if (v && !placeById(v) && !confirm(`地名 ${v} は未登録です。このまま設定しますか？（「新しい地名」で登録できます）`)) { e.target.value = p.placeId ?? ""; return; }
      if (v) p.placeId = v; else delete p.placeId;
      markPortsDirty();
    };
    if ($("pOpenPlace")) $("pOpenPlace").onclick = () => selectPlace(p.placeId);
    $("pNewPlace").onclick = () => {
      const place = createPlace(C.regionOf(p.portId), p.name);
      if (place) { p.placeId = place.placeId; markPortsDirty(); }
    };
    $("pGuide").onchange = (e) => { const v = e.target.value.trim(); if (v) p.guide = v; else delete p.guide; markPortsDirty(); };
    $("pInfo").onchange = (e) => { const v = e.target.value.trim(); if (v) p.info = v; else delete p.info; markPortsDirty(); };
    $("pZoom").onclick = () => map.flyTo({ center: p.coord, zoom: 17, duration: 600 });
    $("pNewCruise").onclick = () => newCruise(p.portId);
    if ($("pDel")) $("pDel").onclick = () => {
      if (!confirm(`${p.portId} ${p.name} を削除します。ID は再利用されません。よろしいですか？`)) return;
      state.ports = state.ports.filter((x) => x !== p);
      state.retired.push(p.portId);
      state.retiredDirty = true;
      state.view = null; // 1 つ前（prevView）はそのまま。戻るで元の航路などへ戻れる
      markPortsDirty();
    };
  }
}

function panelAction(ds) {
  const route = routeView();
  const key = route && C.routeKey(route.layer, route.routeId);
  const d = key && state.details.get(key);
  const ids = d?.portIds;
  const n = Number(ds.n);
  switch (ds.act) {
    case "up": [ids[n - 1], ids[n]] = [ids[n], ids[n - 1]]; markDetailDirty(key); break;
    case "down": [ids[n + 1], ids[n]] = [ids[n], ids[n + 1]]; markDetailDirty(key); break;
    case "rm": ids.splice(n, 1); markDetailDirty(key); break;
    case "rmAlt":
      d.altPorts.splice(n, 1);
      if (!d.altPorts.length) delete d.altPorts;
      markDetailDirty(key);
      break;
    case "pick": selectPort(ds.id); break;
    case "focus": route.lineIndex = Number(ds.line); refreshMap(); renderPanel(); break;
    case "flip": flipLine(route.layer, Number(ds.line)); break;
    case "editLine":
      if (isEditing(route.layer, Number(ds.line))) endLineEdit();
      else startLineEdit(route.layer, Number(ds.line));
      break;
    case "undoLine": undoLineEdit(); break;
    case "dupRoute": duplicateRoute(route.layer, route.routeId); break;
    case "newDetail": newDetail(route.layer, route.routeId); break;
    case "syncToLines":
      for (const x of C.lineDiffs(routeFeatures(route.layer, route.routeId), d)) setLinesField(key, x.field, x.detail ?? "");
      recompute();
      break;
    case "syncToDetail":
      for (const x of C.lineDiffs(routeFeatures(route.layer, route.routeId), d)) state.details.set(key, C.setDetailField(state.details.get(key), x.field, x.expected ?? ""));
      markDetailDirty(key);
      break;
    case "fixBbox": setDetail(key, "bbox", C.computeBbox(routeFeatures(route.layer, route.routeId))); break;
    case "route": selectRoute(ds.layer, ds.route); break;
    case "cruise": if (openView({ kind: "cruise", cruiseId: ds.cruise })) fitView(state.view); break;
  }
}

const ADD_MODE_HINTS = {
  main: "追加する乗り場をクリック（Esc で終了）",
  alt: "条件付きで追加する乗り場をクリック（Esc で終了）",
  cruisePort: "周遊船の乗り場にする港をクリック（Esc で終了）",
  newCruise: "新しい周遊船の乗り場にする港をクリック（Esc で終了）",
};

/** @param {false | "main" | "alt" | "cruisePort" | "newCruise"} mode */
function toggleAddMode(mode, silent) {
  state.addMode = mode;
  $("mapHint").style.display = mode ? "block" : "none";
  $("mapHint").textContent = ADD_MODE_HINTS[mode] ?? "";
  if (!silent) renderPanel();
}

/** キーの順を保ったまま afterKey の直後に key を入れる（details の差分を読みやすくする） */
function insertAfter(obj, afterKey, key, value) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = v;
    if (k === afterKey) out[key] = value;
  }
  if (!(key in out)) out[key] = value;
  return out;
}

function addPortToRoute(portId) {
  const route = routeView();
  if (!route) return;
  const key = C.routeKey(route.layer, route.routeId);
  let d = state.details.get(key);
  if (C.routePortIds(d).includes(portId)) { status(`${portId} は既にこの航路に入っています`); return; }
  if (state.addMode === "alt") {
    if (!d.altPorts) { d = insertAfter(d, "portIds", "altPorts", []); state.details.set(key, d); }
    d.altPorts.push({ portId });
    status(`${portId} を条件付きで追加しました。条件を入力してください`);
  } else {
    d.portIds ??= [];
    d.portIds.push(portId);
    status(`${portId} を追加しました（順番は ↑↓ で調整）`);
  }
  markDetailDirty(key);
}

// ---------------- 幅の調整 ----------------
// 左の列の幅（320〜800px）と、一覧：編集欄の高さの比。localStorage に残す

const SIDE_MIN = 320;
const SIDE_MAX = 800;
const LIST_RATIO = 0.25; // 初期値。編集欄を広くとる
const LIST_RATIO_MIN = 0.1;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function applyLayout() {
  const w = clamp(Number(localStorage.getItem("editor.sideWidth")) || 400, SIDE_MIN, SIDE_MAX);
  $("app").style.gridTemplateColumns = `${w}px 6px 1fr`;
  setListRatio(Number(localStorage.getItem("editor.listRatio")) || LIST_RATIO);
}

/** 一覧：編集欄の高さの比を変え、実際に使った比を返す */
function setListRatio(value) {
  const r = clamp(value, LIST_RATIO_MIN, 0.9);
  $("list").style.flexGrow = r;
  $("panel").style.flexGrow = 1 - r;
  return r;
}

/** 境目をドラッグしている間 move(e) を呼び、離したら保存する */
function dragSplitter(el, move, save) {
  el.onpointerdown = (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
    el.onpointermove = (ev) => move(ev);
    el.onpointerup = () => {
      el.onpointermove = null;
      el.onpointerup = null;
      el.classList.remove("dragging");
      save();
      map.resize();
    };
  };
}

function initSplitters() {
  applyLayout();
  let width = null;
  dragSplitter($("sideSplit"), (e) => {
    width = Math.round(clamp(e.clientX - $("app").getBoundingClientRect().left, SIDE_MIN, SIDE_MAX));
    $("app").style.gridTemplateColumns = `${width}px 6px 1fr`;
    map.resize();
  }, () => { if (width) localStorage.setItem("editor.sideWidth", String(width)); });
  let ratio = null;
  dragSplitter($("listSplit"), (e) => {
    const top = $("list").getBoundingClientRect().top;
    const total = $("panel").getBoundingClientRect().bottom - top - $("listSplit").offsetHeight;
    ratio = setListRatio((e.clientY - top) / total);
  }, () => { if (ratio) localStorage.setItem("editor.listRatio", ratio.toFixed(3)); });
  // ダブルクリックで一覧を最小にする。最小のときは初期値に戻す
  $("listSplit").ondblclick = () => {
    const now = Number($("list").style.flexGrow);
    ratio = setListRatio(now > LIST_RATIO_MIN + 0.01 ? LIST_RATIO_MIN : LIST_RATIO);
    localStorage.setItem("editor.listRatio", ratio.toFixed(3));
  };
}
