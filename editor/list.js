// ---------------- 確認リスト ----------------

function recompute() {
  state.issues = C.computeIssues({ layers: state.layers, details: state.details, ports: state.ports, reviewed: state.review.reviewed,
    extraUsed: new Set([...state.cruises.values()].map((c) => c.portId).filter(Boolean)) });
  state.foreign = C.createForeignOnly({ details: state.details, ports: state.ports });
  state.routeItems = C.computeRouteItems({ layers: state.layers, details: state.details, urlReport: state.urlReport, today: today(), staleDays: Number($("stale").value) });
  computeCruiseItems();
  renderTabs();
  renderList();
  renderPanel();
  refreshMap();
  updateSaveButton();
}

function computeCruiseItems() {
  state.cruiseItems = CruiseCore.cruiseItems({ cruises: state.cruises, portIds: portById(), today: today(), staleDays: Number($("stale").value) });
}

function itemsForTab(tab) {
  if (tab === "place") {
    const portNames = new Map();
    for (const p of state.ports) if (p.placeId) portNames.set(p.placeId, [...(portNames.get(p.placeId) ?? []), p.name]);
    // 近い地名が並ぶように、都道府県（海外は国）ごとにまとめる
    return [...state.places].sort((a, b) => a.region.localeCompare(b.region) || a.placeId.localeCompare(b.placeId)).map((pl) => ({
      key: `place:${pl.placeId}`, type: "place", placeId: pl.placeId, name: pl.name,
      reasons: [`${pl.kind === "island" ? "島" : "まち"}・乗り場 ${portNames.get(pl.placeId)?.length ?? 0}${pl.page ? "・港一覧に掲載" : ""}`, ...(portNames.has(pl.placeId) ? [portNames.get(pl.placeId).join("、")] : [])],
      portNames: portNames.get(pl.placeId), reviewed: false,
    }));
  }
  if (tab === "route") return state.routeItems;
  if (tab === "cruiseAll") return state.cruiseItems;
  if (tab === "cruiseStale") return state.cruiseItems.filter((i) => !i.reviewed);
  if (tab === "cruiseIssue") return state.cruiseItems.filter((i) => i.problems.length);
  if (tab === "cruiseMemo") return state.cruiseItems.filter((i) => i.memo);
  if (tab === "routeStale") return state.routeItems.filter((i) => !i.reviewed);
  if (tab === "portAll") return portItems();
  if (tab === "url") return urlItems();
  if (tab === "routeIssue") {
    return state.routeItems.filter((i) => i.problems.length).map((i) => {
      const key = `routeissue:${i.layer}/${i.routeId}`;
      return { ...i, key, type: "routeissue", reasons: i.problems, reviewed: Boolean(state.review.reviewed[key]) };
    });
  }
  if (tab === "noplace") return C.computePlaceIssues(state.ports, state.places);
  if (tab === "draftName") return state.issues.filter((i) => i.type === "draft" && i.priority === 0);
  if (tab === "draft") return state.issues.filter((i) => i.type === "draft" && i.priority !== 0);
  return state.issues.filter((i) => i.type === tab);
}

/** 港の作業は日本に関わる分が対象。国外で完結する航路・乗り場・地名は既定で隠す（航路タブは対象外） */
function isForeignItem(i) {
  const f = state.foreign;
  if (!f || i.type === "route" || i.type === "routeissue" || i.type === "urlcheck" || i.type === "cruise") return false;
  if (i.layer && i.routeId != null) return f.route(state.details.get(C.routeKey(i.layer, i.routeId)));
  if (i.portId) return f.port(i.portId);
  if (i.placeId) {
    const pl = placeById(i.placeId);
    return f.place(i.placeId) || (!state.ports.some((p) => p.placeId === i.placeId) && pl && !/^\d{2}$/.test(pl.region));
  }
  return false;
}
function tabItems(tab) {
  const items = itemsForTab(tab);
  return $("showForeign").checked ? items : items.filter((i) => !isForeignItem(i));
}

/** URL の確認結果の一覧（OK も含む全航路）。NG → 未確認 → OK の順。OK は reviewed（灰色・タブの件数に数えない） */
function urlItems() {
  const results = new Map((state.urlReport?.results ?? []).map((r) => [C.routeKey(String(r.layer).replace(/^details\//, ""), r.routeId), r]));
  const rank = { ng: 0, none: 1, unchecked: 2, ok: 3 };
  return state.routeItems.filter((i) => state.details.has(C.routeKey(i.layer, i.routeId))).map((i) => {
    const d = state.details.get(C.routeKey(i.layer, i.routeId));
    const r = results.get(C.routeKey(i.layer, i.routeId));
    const url = d.url ?? "";
    let kind; let label;
    if (!url) { kind = "none"; label = "URL なし"; }
    else if (!r || r.url !== url) { kind = "unchecked"; label = "未確認（確認後に URL が変わった）"; }
    else if (r.ok) { kind = "ok"; label = `OK ${r.status}`; }
    else { kind = "ng"; label = `NG ${r.status ?? r.error ?? ""}`; }
    if (d.status === "closed") label += "・廃止";
    return { ...i, key: `url:${i.layer}/${i.routeId}`, type: "urlcheck", url, urlKind: kind, reasons: [label, url], reviewed: kind === "ok" };
  }).sort((a, b) => rank[a.urlKind] - rank[b.urlKind] || a.layer.localeCompare(b.layer) || a.routeId.localeCompare(b.routeId, undefined, { numeric: true }));
}

function visibleItems() {
  const q = $("q").value.trim();
  const layer = ROUTE_TABS.includes(state.tab) ? $("layerFilter").value : "";
  return tabItems(state.tab).filter((i) => {
    if (!$("showReviewed").checked && i.reviewed && !LIST_TABS.includes(state.tab)) return false;
    if (layer && i.layer !== layer) return false;
    if (!q) return true;
    return [i.name, i.portId, i.routeId, i.cruiseId, i.assignedPortId, i.layer, i.placeId, i.url, i.type === "urlcheck" ? i.reasons[0] : "", ...(i.portNames ?? [])].some((v) => String(v ?? "").includes(q));
  });
}

function tabCount(id) {
  const items = tabItems(id);
  if (id === "url") return items.filter((i) => i.urlKind === "ng").length; // URL は NG の件数
  return LIST_TABS.includes(id) ? items.length : items.filter((i) => !i.reviewed).length;
}
function renderTabs() {
  $("tabs").innerHTML = "";
  const main = MAIN_TABS.find((m) => m.id === state.main);
  const row1 = document.createElement("div");
  row1.className = "mainTabs";
  for (const m of MAIN_TABS) {
    const b = document.createElement("button");
    b.textContent = m.label;
    b.className = m.id === state.main ? "active" : "";
    b.onclick = () => {
      if (state.main === m.id) return;
      state.main = m.id;
      state.tab = m.filters[0].id;
      renderTabs(); renderList(); renderPanel();
    };
    row1.appendChild(b);
  }
  const row2 = document.createElement("div");
  row2.className = "subTabs";
  for (const t of main.filters) {
    const b = document.createElement("button");
    b.textContent = `${t.label} ${state.root ? tabCount(t.id) : ""}`.trim();
    b.className = state.tab === t.id ? "active" : "";
    b.onclick = () => { state.tab = t.id; renderTabs(); renderList(); };
    row2.appendChild(b);
  }
  $("tabs").append(row1, row2);
  // 確認日の日数（#stale）は航路と周遊船で共通。レイヤーの絞り込みは航路だけ
  $("routeFilters").classList.toggle("show", ROUTE_TABS.includes(state.tab) || CRUISE_TABS.includes(state.tab));
  $("layerFilter").style.display = ROUTE_TABS.includes(state.tab) ? "" : "none";
}

function itemTitle(i) {
  if (i.type === "endpoint") return `${i.layer} ${i.routeId}（line ${i.lineId}・${i.end === 0 ? "始点" : "終点"}）${i.name}`;
  if (i.type === "route" || i.type === "routeissue" || i.type === "urlcheck") return `${i.layer} ${i.routeId} ${i.name}`;
  if (i.type === "cruise") return `${i.cruiseId} ${i.name}`;
  if (i.type === "single") return `${i.layer} ${i.routeId} ${i.name ?? ""}`;
  if (i.type === "place" || i.type === "emptyplace" || i.type === "badplace") return `${i.name}（${i.placeId}）`;
  return `${i.portId} ${i.name}`;
}

function renderList() {
  const items = visibleItems();
  const list = $("list");
  list.innerHTML = "";
  if (!items.length) { list.innerHTML = `<p class="muted" style="padding:8px">${state.root ? "項目はありません" : "フォルダを開いてください。"}</p>`; return; }
  const frag = document.createDocumentFragment();
  for (const i of items.slice(0, 2000)) {
    const div = document.createElement("div");
    div.className = `item${i.key === state.selectedKey ? " selected" : ""}${i.reviewed ? " reviewed" : ""}`;
    if (i.key === state.selectedKey) div.style.setProperty("--kind", KIND_COLORS[viewOfItem(i).kind]);
    div.innerHTML = `<div class="t">${esc(itemTitle(i))}</div><div class="r">${esc(i.reasons.join(" / "))}</div>`;
    div.onclick = () => selectItem(i);
    frag.appendChild(div);
  }
  if (state.tab === "url") {
    const at = state.urlReport?.generatedAt;
    frag.prepend(Object.assign(document.createElement("p"), {
      className: "muted", style: "padding:4px 8px;margin:0",
      textContent: at ? `URL チェック：${new Date(at).toLocaleString("ja-JP")}（node scripts/check-details-urls.mjs で更新）` : "url-health-report.json がありません（node scripts/check-details-urls.mjs で作る）",
    }));
  }
  list.appendChild(frag);
  if (items.length > 2000) list.insertAdjacentHTML("beforeend", `<p class="muted" style="padding:8px">ほか ${items.length - 2000} 件（絞り込んでください）</p>`);
}

/** 線の形の編集中・追加モード中（周遊船の乗り場選びも含む）は true（ステータスに案内を出す） */
function editBusy() {
  if (!state.edit && !state.addMode) return false;
  status("編集中です（Esc で抜けてから選んでください）");
  return true;
}

/**
 * 編集欄に出すものを切り替える。編集中は切り替えずに false。
 * key を渡すと一覧のその行を選択にする。渡さなければ、表示中の一覧で同じものを指す行を選ぶ
 * （航路は、表示中の一覧になければ航路の全件から選ぶ。どのタブからでも「確認日を今日にして次へ」を出すため）
 */
function openView(view, { key } = {}) {
  if (editBusy()) return false;
  const cur = state.view;
  if (cur && !sameView(cur, view)) state.prevView = cur;
  if (sameView(state.prevView, view)) state.prevView = null;
  if (!sameView(cur, view)) state.jsonEdit = null; // JSON 編集中の内容は別の項目に持ち越さない
  state.view = view;
  if (key !== undefined) state.selectedKey = key;
  else {
    const sel = currentItem();
    if (!view) state.selectedKey = null;
    else if (!sel || !sameView(viewOfItem(sel), view)) {
      const match = (i) => sameView(viewOfItem(i), view);
      const all = view.kind === "route" ? state.routeItems : view.kind === "cruise" ? state.cruiseItems : [];
      state.selectedKey = (visibleItems().find(match) ?? all.find(match))?.key ?? null;
    }
  }
  renderList();
  renderPanel();
  refreshMap();
  return true;
}

/** 一覧の行が指すもの */
function viewOfItem(i) {
  if (i.type === "place" || i.type === "emptyplace" || i.type === "badplace") return { kind: "place", placeId: i.placeId };
  if (i.type === "cruise") return { kind: "cruise", cruiseId: i.cruiseId };
  if (i.layer && i.routeId != null) {
    const lineIndex = i.type === "endpoint" ? routeFeatures(i.layer, i.routeId).find((f) => f.properties.lineId === i.lineId && endpointMatches(f, i))?.lineIndex ?? null : null;
    return { kind: "route", layer: i.layer, routeId: String(i.routeId), lineIndex };
  }
  return { kind: "port", portId: i.portId };
}

/** 開いたものが見えるように地図を動かす */
function fitView(view) {
  if (view?.kind === "route") {
    const rf = routeFeatures(view.layer, view.routeId);
    if (view.lineIndex != null) {
      const coords = [];
      rf.filter((f) => f.lineIndex === view.lineIndex).forEach((f) => { const e = C.getEndpoints(f.geometry); if (e) coords.push(...e); });
      fitTo(coords, 15);
      return;
    }
    const b = C.computeBbox(rf.length ? rf : closedFeatures(view.layer, view.routeId));
    if (b) fitTo([[b[0], b[1]], [b[2], b[3]]], 14);
  } else if (view?.kind === "port" || view?.kind === "cruise") {
    const p = portById().get(view.kind === "port" ? view.portId : state.cruises.get(view.cruiseId)?.portId);
    if (p) map.flyTo({ center: p.coord, zoom: 16, duration: 600 });
  } else if (view?.kind === "place") {
    fitTo(state.ports.filter((p) => p.placeId === view.placeId).map((p) => p.coord), 15);
  }
}

function selectItem(i) {
  const view = viewOfItem(i);
  // 港の一覧で乗り場を選んでも、航路は開かない（航路へは「使っている航路・周遊船」から移る）
  if (!openView(view, { key: i.key })) return;
  if (i.type === "endpoint" || i.type === "single") {
    const rf = routeFeatures(i.layer, i.routeId);
    const coords = [];
    const target = view.lineIndex != null ? rf.filter((f) => f.lineIndex === view.lineIndex) : rf;
    target.forEach((f) => { const e = C.getEndpoints(f.geometry); if (e) coords.push(...e); });
    if (i.type === "endpoint") {
      const p = portById().get(i.assignedPortId);
      if (p) coords.push(p.coord);
    }
    fitTo(coords, 15);
  } else if (view.kind === "port" && i.coord) {
    map.flyTo({ center: i.coord, zoom: 16, duration: 600 });
  } else fitView(view);
}
function endpointMatches(f, i) {
  const e = C.getEndpoints(f.geometry);
  return e && e[i.end][0] === i.coord[0] && e[i.end][1] === i.coord[1];
}

/** 乗り場の全件一覧。出典・地名・使っている航路の数 */
function portItems() {
  const uses = new Map();
  for (const d of state.details.values()) for (const id of C.routePortIds(d)) uses.set(id, (uses.get(id) ?? 0) + 1);
  const cruiseUses = new Map();
  for (const c of state.cruises.values()) if (c.portId) cruiseUses.set(c.portId, (cruiseUses.get(c.portId) ?? 0) + 1);
  // 日本の乗り場を先に、ID 順
  const order = (p) => `${C.isJapanPortId(p.portId) ? 0 : 1}${p.portId}`;
  return [...state.ports].sort((a, b) => order(a).localeCompare(order(b))).map((p) => ({
    key: `port:${p.portId}`, type: "port", portId: p.portId, name: p.name, coord: p.coord,
    reasons: [`${p.source}・${placeLabel(p.placeId)}・航路 ${uses.get(p.portId) ?? 0}・周遊船 ${cruiseUses.get(p.portId) ?? 0}`], reviewed: false,
  }));
}

/** 航路を選んで、その航路へ移動する（地図の線のクリックなどから） */
function selectRoute(layer, routeId) {
  const view = { kind: "route", layer, routeId: String(routeId), lineIndex: null };
  if (openView(view)) fitView(view);
}

function routesUsing(portId) {
  const out = [];
  for (const [key, d] of state.details) {
    if (C.routePortIds(d).includes(portId)) {
      const [layer, routeId] = key.split("/");
      const alt = (d.altPorts ?? []).find((a) => a.portId === portId);
      out.push({ layer, routeId, routeName: d.routeName, businessName: d.businessName, alt });
    }
  }
  return out;
}

/** 乗り場を使っている周遊船（廃止した closed も含める。乗り場を消すと details が壊れるため） */
function cruisesUsing(portId) {
  const out = [];
  for (const [cruiseId, d] of state.cruises) {
    if (d.portId === portId) out.push({ cruiseId, businessName: d.businessName, cruiseName: d.cruiseName });
  }
  return out;
}

function currentItem() {
  return [...state.issues, ...state.cruiseItems, ...itemsForTab("noplace"), ...itemsForTab("place"), ...itemsForTab("route"), ...itemsForTab("routeIssue"), ...itemsForTab("url"), ...itemsForTab("portAll")]
    .find((i) => i.key === state.selectedKey) ?? null;
}

function setReviewed(key, value) {
  if (value) state.review.reviewed[key] = new Date().toISOString().slice(0, 10);
  else delete state.review.reviewed[key];
  state.reviewDirty = true;
  recompute();
}

function selectNext() {
  const items = visibleItems();
  const idx = items.findIndex((i) => i.key === state.selectedKey);
  const next = items[idx + 1] ?? items.find((i) => !i.reviewed && i.key !== state.selectedKey);
  if (next) selectItem(next);
}
