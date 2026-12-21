// ---------------- 周遊船の編集欄 ----------------
// 値の変更は CruiseCore.setCruiseField / setCourseField を通す（既存キーの位置は動かさず、空ならキーを消す）

const cruiseView = () => (state.view?.kind === "cruise" ? state.view : null);
// 一覧・見出し・地図に出る項目だけ、変えたら描き直す（ほかは入力中のフォーカスを保つため描き直さない）
const CRUISE_REDRAW_FIELDS = new Set(["businessName", "cruiseName", "url", "lastChecked"]);
const WATER_NAMES = [["sea", "海"], ["lake", "湖"], ["river", "川"]];

/** 周遊船の項目を変えて保存対象にする */
function setCruise(cruiseId, key, value, redraw = true) {
  state.cruises.set(cruiseId, CruiseCore.setCruiseField(state.cruises.get(cruiseId), key, value));
  cruiseChanged(cruiseId, redraw);
}
function cruiseChanged(cruiseId, redraw = true) {
  state.cruiseDirty.add(cruiseId);
  if (redraw) { recompute(); return; }
  computeCruiseItems();
  renderTabs();
  renderList();
  updateSaveButton();
}

/** 周遊船の検証の問題の件数（保存後のステータス用） */
function cruiseProblemCount() {
  return state.cruiseItems.reduce((n, i) => n + i.problems.length, 0);
}

const newCruiseButton = () =>
  `<button data-mode="newCruise" class="${state.addMode === "newCruise" ? "on" : ""}">${state.addMode === "newCruise" ? "乗り場を選んでいます（Esc で終了）" : "新しい周遊船（乗り場を地図で選ぶ）"}</button>`;

function cruiseSection() {
  const { cruiseId } = cruiseView();
  const d = state.cruises.get(cruiseId);
  if (!d) return `<p>周遊船がありません：${esc(cruiseId)}</p>`;
  const problems = CruiseCore.validateCruise(cruiseId, d, portById());
  const text = (field, label, ph = "") =>
    `<div class="row"><label>${label}</label><input data-field="${field}" value="${esc(d[field] ?? "")}" placeholder="${esc(ph)}"></div>`;
  const port = d.portId ? portById().get(d.portId) : null;
  const picking = state.addMode === "cruisePort";
  const wiki = (d.wikipedia ?? []).map((w, n) => `<li>
      <input data-field="w:${n}:title" value="${esc(w.title ?? "")}" placeholder="記事名" style="flex:1">
      <input data-field="w:${n}:url" value="${esc(w.url ?? "")}" placeholder="https://ja.wikipedia.org/wiki/…" style="flex:2">
      <button data-cact="wikiMove" data-n="${n}" data-d="-1" ${n === 0 ? "disabled" : ""}>↑</button>
      <button data-cact="wikiMove" data-n="${n}" data-d="1" ${n === d.wikipedia.length - 1 ? "disabled" : ""}>↓</button>
      <button data-cact="wikiRm" data-n="${n}">削除</button></li>`).join("");
  return `${problems.length ? `<div style="color:#b45309;margin:4px 0">問題（保存はできます）：
      <ul style="margin:2px 0;padding-left:18px">${problems.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    <h2>詳細</h2>
    ${text("businessName", "事業者名")}
    ${text("cruiseName", "周遊船名", "例：松島湾遊覧船")}
    <div class="row"><label>乗り場</label><input data-field="portId" list="cruisePortOptions" value="${esc(d.portId ?? "")}" placeholder="乗り場 ID（例 JP04022）">
      <button data-mode="cruisePort" class="${picking ? "on" : ""}">${picking ? "選んでいます（Esc で終了）" : "地図で選ぶ"}</button></div>
    <datalist id="cruisePortOptions">${state.ports.map((p) => `<option value="${esc(p.portId)}">${esc(p.name)}</option>`).join("")}</datalist>
    <div class="row"><label></label><span class="muted" style="flex:1">${port ? esc(port.name) : d.port ? `乗り場マスターに未登録：${esc(d.port.name ?? "")}` : "（未設定）"}</span>
      ${port ? `<button data-cact="openPort">乗り場を開く</button>` : ""}</div>
    <div class="row"><label>水域</label><select data-field="water">${d.water ? "" : opt("", "未設定", "")}${WATER_NAMES.map(([v, l]) => opt(v, l, d.water)).join("")}${d.water && !CruiseCore.WATER.has(d.water) ? opt(d.water, d.water, d.water) : ""}</select></div>
    <div class="row"><label>URL</label><input data-field="url" value="${esc(d.url ?? "")}">${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">開く</a>` : ""}</div>
    ${text("season", "運航期間", "例：4月下旬～11月下旬")}
    ${text("shipName", "船名")}
    ${text("info", "情報", "補足（地図のドロワーに出る）")}
    <h2>コース（${(d.courses ?? []).length}）</h2>
    ${(d.courses ?? []).map((c, n) => courseBlock(c, n, d.courses.length)).join("")}
    <div class="actions"><button data-cact="courseAdd">コースを追加</button></div>
    <h2>Wikipedia</h2>
    <ul class="ports">${wiki || "<li class='muted'>なし</li>"}</ul>
    <div class="actions"><button data-cact="wikiAdd">記事を追加</button></div>
    <h2>状態</h2>
    <div class="row"><label>廃止</label><label style="width:auto"><input type="checkbox" id="cClosed" ${d.status === "closed" ? "checked" : ""}> 廃止（地図の点から外す。details は残す）</label></div>
    ${d.status === "closed" || d.closedDate ? `<div class="row"><label>廃止日</label><input type="date" data-field="closedDate" value="${esc(d.closedDate ?? "")}"></div>` : ""}
    <div class="row"><label>確認日</label><input type="date" data-field="lastChecked" value="${esc(d.lastChecked ?? "")}"><button data-cact="today">今日</button></div>
    <div class="actions">${newCruiseButton()}${state.newCruises.has(cruiseId) ? `<button data-cact="delete">この周遊船を削除</button>` : ""}</div>`;
}

function courseBlock(c, n, count) {
  const field = (key, label, ph = "") =>
    `<div class="row"><label>${label}</label><input data-field="c:${n}:${key}" value="${esc(c[key] ?? "")}" placeholder="${esc(ph)}"></div>`;
  return `<div class="course" style="border-left:3px solid ${KIND_COLORS.cruise};padding-left:6px;margin:6px 0">
    <div class="actions" style="margin:0"><b style="flex:1">コース ${n + 1}</b>
      <button data-cact="courseMove" data-n="${n}" data-d="-1" ${n === 0 ? "disabled" : ""}>↑</button>
      <button data-cact="courseMove" data-n="${n}" data-d="1" ${n === count - 1 ? "disabled" : ""}>↓</button>
      <button data-cact="courseRm" data-n="${n}">削除</button></div>
    ${field("name", "名前")}
    ${field("durationInfo", "所要時間", "例：一周 約50分")}
    ${field("fare", "料金", "例：大人 1,500円")}
    <div class="row"><label>見どころ</label><textarea data-field="c:${n}:spots" rows="2" placeholder="1 行に 1 つ">${esc((c.spots ?? []).join("\n"))}</textarea></div>
    ${field("season", "運航期間", "コースだけ違うとき")}
  </div>`;
}

/** Wikipedia の 1 件の key を v にする。title・url の順を保ち、空ならキーを消す */
function wikiEntry(w, key, v) {
  const next = { ...w, [key]: v };
  const out = {};
  for (const k of ["title", "url"]) if (next[k]) out[k] = next[k];
  for (const [k, value] of Object.entries(w)) if (k !== "title" && k !== "url") out[k] = value;
  return out;
}

/** 配列の n 番目を delta だけ動かした新しい配列 */
function moved(list, n, delta) {
  const out = [...list];
  const m = n + delta;
  if (m < 0 || m >= out.length) return out;
  [out[n], out[m]] = [out[m], out[n]];
  return out;
}

function bindCruiseForm() {
  const view = cruiseView();
  if (!view || !state.cruises.has(view.cruiseId)) return;
  const id = view.cruiseId;
  const get = () => state.cruises.get(id);
  $("panel").querySelectorAll("[data-field]").forEach((el) => (el.onchange = () => {
    const field = el.dataset.field;
    const v = el.value.trim();
    const [kind, n, key] = field.split(":");
    if (kind === "c") {
      const value = key === "spots" ? CruiseCore.spotsFromText(el.value) : v;
      const courses = get().courses.map((c, i) => (i === Number(n) ? CruiseCore.setCourseField(c, key, value) : c));
      setCruise(id, "courses", courses, false);
    } else if (kind === "w") {
      const list = get().wikipedia.map((w, i) => (i === Number(n) ? wikiEntry(w, key, v) : w));
      setCruise(id, "wikipedia", list, false);
    } else if (field === "portId") {
      setCruisePort(id, v);
    } else {
      setCruise(id, field, v, CRUISE_REDRAW_FIELDS.has(field));
    }
  }));
  if ($("cClosed")) $("cClosed").onchange = (e) => {
    let d = get();
    if (e.target.checked) {
      d = CruiseCore.setCruiseField(d, "status", "closed");
      if (!d.closedDate) d = CruiseCore.setCruiseField(d, "closedDate", today());
    } else {
      d = CruiseCore.setCruiseField(CruiseCore.setCruiseField(d, "status", ""), "closedDate", "");
    }
    state.cruises.set(id, d);
    cruiseChanged(id);
  };
  $("panel").querySelectorAll("button[data-cact]").forEach((b) => (b.onclick = () => cruiseAction(id, b.dataset)));
}

function cruiseAction(id, ds) {
  const d = state.cruises.get(id);
  const n = Number(ds.n);
  switch (ds.cact) {
    case "today": setCruise(id, "lastChecked", today()); break;
    case "openPort": selectPort(d.portId); break;
    case "courseAdd": setCruise(id, "courses", [...(d.courses ?? []), { name: "" }]); break;
    case "courseMove": setCruise(id, "courses", moved(d.courses, n, Number(ds.d))); break;
    case "courseRm":
      if (d.courses.length === 1 && !confirm("最後のコースです。消すと「courses が空」の問題になります。消しますか？")) return;
      setCruise(id, "courses", d.courses.filter((_, i) => i !== n));
      break;
    case "wikiAdd": setCruise(id, "wikipedia", [...(d.wikipedia ?? []), {}]); break;
    case "wikiMove": setCruise(id, "wikipedia", moved(d.wikipedia, n, Number(ds.d))); break;
    case "wikiRm": setCruise(id, "wikipedia", d.wikipedia.filter((_, i) => i !== n)); break;
    case "delete": deleteCruise(id); break;
  }
}

/** 乗り場を設定する。未登録の乗り場（port）があれば、登録済みの乗り場に置き換える */
function setCruisePort(id, portId) {
  if (portId && !portById().has(portId) && !confirm(`乗り場 ${portId} は乗り場マスターにありません。このまま設定しますか？`)) { renderPanel(); return; }
  let d = CruiseCore.setCruiseField(state.cruises.get(id), "portId", portId);
  if (portId && d.port) d = CruiseCore.setCruiseField(d, "port", undefined);
  state.cruises.set(id, d);
  cruiseChanged(id);
  refreshMap();
}

/** 地図で乗り場を押したとき（追加モードが cruisePort / newCruise のとき）。扱ったら true */
function pickCruisePort(portId) {
  if (state.addMode === "cruisePort") {
    const view = cruiseView();
    toggleAddMode(false, true);
    if (view) setCruisePort(view.cruiseId, portId);
    return true;
  }
  if (state.addMode === "newCruise") {
    toggleAddMode(false, true);
    newCruise(portId);
    return true;
  }
  return false;
}

/** 乗り場を決めて新しい周遊船を作る。ID はその地域の次の番号（既存の全 details が対象） */
function newCruise(portId) {
  if (editBusy()) return;
  const cruiseId = CruiseCore.nextCruiseId(state.cruises.keys(), portId);
  state.cruises.set(cruiseId, { businessName: "", cruiseName: "", portId, water: "sea", url: "", courses: [{ name: "" }], lastChecked: today() });
  state.newCruises.add(cruiseId);
  state.cruiseDirty.add(cruiseId);
  computeCruiseItems();
  openView({ kind: "cruise", cruiseId });
  recompute();
  status(`周遊船 ${cruiseId} を作りました（保存で details/seaRoute_cruise/${cruiseId}.json を書き出します）`);
}

/** 読み込み後に作った周遊船だけ削除できる。保存済みならファイルも消す（既存の周遊船は廃止で扱う） */
async function deleteCruise(cruiseId) {
  if (!state.newCruises.has(cruiseId)) return;
  if (!confirm(`周遊船 ${cruiseId} を削除します。保存済みならファイルも今すぐ消します。よろしいですか？`)) return;
  try {
    const dir = await (await state.root.getDirectoryHandle("details")).getDirectoryHandle("seaRoute_cruise");
    await dir.removeEntry(`${cruiseId}.json`);
    fileTimes.delete(fileKey(dir, `${cruiseId}.json`));
  } catch (e) {
    if (e.name !== "NotFoundError") { console.error(e); alert(`削除に失敗：${e.message}`); return; }
  }
  state.cruises.delete(cruiseId);
  state.cruiseDirty.delete(cruiseId);
  state.newCruises.delete(cruiseId);
  if (sameView(state.prevView, { kind: "cruise", cruiseId })) state.prevView = null;
  state.view = null;
  state.selectedKey = null;
  recompute();
  status(`周遊船 ${cruiseId} を削除しました`);
}
