// ---------------- Claude確認 ----------------
// Claude が加えた変更・質問を 1 件ずつ見て、返事を書く画面。
//   tools/review/items.json   … Claude が書く（エディターは読むだけ）
//   tools/review/replies.json … エディターが書く（Claude は読むだけ）
// 書く側を分けて、同時に開いていても上書きし合わないようにする。tools/ は git に入れない。
//
// 項目 { id, kind, target, title, note, sources: [{ label, url }], before: { 項目: 値 }, after: { 項目: 値 }, thread: [{ by, text }], answeredAt }
//   target は state.view と同じ形（{ kind: "route", layer, routeId } など）。before の null は「値なし」
// 返事 { status: "ok" | "revert", comment, at }

const CLAUDE_KIND_NAMES = Object.fromEntries(CLAUDE_KINDS);
const FIELD_NAMES = {
  businessName: "事業者名", routeName: "航路名", cruiseName: "周遊船名", name: "名前", url: "URL", info: "情報", note: "運航状態", freq: "便数", freqInfo: "運航頻度",
  car: "車", bike: "バイク", bicycle: "自転車", shipName: "船名", durationInfo: "乗船時間", season: "運航時期", status: "廃止", closedDate: "廃止日",
  portIds: "主な港", altPorts: "条件付きの港", portId: "乗り場", placeId: "地名", coord: "位置", courses: "コース", lastChecked: "確認日",
};

const claudeSame = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 項目が指すデータの今の中身。なければ null */
function claudeData(target) {
  if (target?.kind === "route") return state.details.get(C.routeKey(target.layer, target.routeId)) ?? null;
  if (target?.kind === "cruise") return state.cruises.get(target.cruiseId) ?? null;
  if (target?.kind === "port") return portById().get(target.portId) ?? null;
  if (target?.kind === "place") return placeById(target.placeId) ?? null;
  return null;
}

/** いま有効な返事。Claude が答えたあとは、前の返事を数えない（もう一度見てもらうため） */
function claudeReply(item) {
  const r = state.claudeReplies[item.id];
  if (!r || (item.answeredAt && r.at <= item.answeredAt)) return null;
  return r;
}

/** 変わった項目ごとの { field, before, now, edited }。now は今のデータなので、この画面で直した値がそのまま出る */
function claudeRows(item) {
  const data = claudeData(item.target);
  if (!data) return [];
  return Object.keys({ ...item.before, ...item.after }).map((field) => ({
    field, before: item.before?.[field] ?? null, now: data[field] ?? null,
    edited: !claudeSame(data[field], item.after?.[field]) && !claudeSame(data[field], item.before?.[field]),
  }));
}

function claudeItems(tab) {
  return state.claudeItems.filter((i) => (tab === "claudeAll" ? true : Boolean(claudeReply(i)) === (tab === "claudeDone"))).map((i) => {
    const r = claudeReply(i);
    const mark = r ? [r.status === "ok" ? "OK" : r.status === "revert" ? "元に戻す" : "", r.comment ? `コメント：${r.comment}` : ""].filter(Boolean).join("・") : "";
    const fields = Object.keys({ ...i.before, ...i.after }).filter((f) => f !== "lastChecked").map((f) => FIELD_NAMES[f] ?? f);
    return {
      key: `claude:${i.id}`, type: "claude", name: i.title, claude: i, kinds: [i.kind], reviewed: false,
      routeId: i.target?.routeId, layer: i.target?.layer, cruiseId: i.target?.cruiseId, placeId: i.target?.placeId,
      reasons: [CLAUDE_KIND_NAMES[i.kind] ?? i.kind, fields.join("・"), mark].filter(Boolean),
    };
  });
}

/** 返事を変える。patch の値が空の項目は消し、何も残らなければ返事そのものを消す */
function setClaudeReply(item, patch) {
  const next = { ...claudeReply(item), ...patch };
  for (const k of Object.keys(next)) if (!next[k]) delete next[k];
  if (next.status || next.comment) state.claudeReplies[item.id] = { ...next, at: new Date().toISOString() };
  else delete state.claudeReplies[item.id];
  state.claudeDirty = true;
}

/** 項目のデータを values（{ 項目: 値 }。null は値なし）にする */
function applyClaudeValues(item, values) {
  const t = item.target;
  if (!claudeData(t)) return;
  for (const [field, value] of Object.entries(values ?? {})) {
    const v = value === null ? undefined : structuredClone(value);
    if (t.kind === "route") setDetail(C.routeKey(t.layer, t.routeId), field, v);
    else if (t.kind === "cruise") setCruise(t.cruiseId, field, v);
    else {
      const d = claudeData(t);
      if (v === undefined) delete d[field]; else d[field] = v;
      if (t.kind === "port") markPortsDirty(); else markPlacesDirty();
    }
  }
}

const claudeCanRevert = (item) => item.kind === "change" && Boolean(claudeData(item.target)) && Object.keys(item.before ?? {}).length > 0;

function claudeValueText(field, v) {
  if (v === null || v === "") return "（なし）";
  if (field === "car" || field === "bike" || field === "bicycle") return CARRY.find(([x]) => x === v)?.[1] ?? String(v);
  if (field === "note") return { season: "季節運航", suspend: "運休" }[v] ?? String(v);
  if (field === "status") return v === "closed" ? "廃止" : String(v);
  if (field === "portIds") return v.map((id) => `${id} ${portById().get(id)?.name ?? "？"}`).join("、");
  if (field === "portId") return `${v} ${portById().get(v)?.name ?? "？"}`;
  if (field === "coord") return `${v[1]}, ${v[0]}`;
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

const claudeUrl = (url) => (/^https?:\/\//.test(url ?? "") ? url : null);

/** 編集欄の上に出す、変更点・Claude のメモ・返事のボタン */
function claudeSection(item) {
  const r = claudeReply(item);
  const rows = claudeRows(item).map((x) => `<tr><th>${esc(FIELD_NAMES[x.field] ?? x.field)}</th><td class="old">${esc(claudeValueText(x.field, x.before))}</td>
    <td class="${claudeSame(x.now, x.before) ? "muted" : "new"}">${esc(claudeValueText(x.field, x.now))}${x.edited ? `<div class="muted">自分で直した値</div>` : ""}</td></tr>`).join("");
  const sources = (item.sources ?? []).filter((s) => claudeUrl(s.url)).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label || s.url)}</a>`).join("　");
  const thread = (item.thread ?? []).map((t) => `<div class="msg ${t.by === "claude" ? "claude" : "you"}"><b>${t.by === "claude" ? "Claude" : "自分"}</b>：${esc(t.text)}</div>`).join("");
  const missing = item.target && !claudeData(item.target) ? `<div style="color:#b45309">データがありません（消したか、ID が変わりました）</div>` : "";
  const btn = (act, label, on, title = "") => `<button data-claude="${act}" class="${on ? "on" : ""}" title="${esc(title)}">${label}</button>`;
  const undoLabel = item.kind === "add" ? "いらない" : "元に戻す";
  const canUndo = claudeCanRevert(item) || item.kind === "add";
  return `<div class="claudeBox">
    <div><span class="claudeKind">${esc(CLAUDE_KIND_NAMES[item.kind] ?? item.kind)}</span> <b>${esc(item.title)}</b></div>
    ${missing}
    ${rows ? `<table><tr><th></th><td class="muted">前</td><td class="muted">今</td></tr>${rows}</table>` : ""}
    ${item.note ? `<div class="msg claude"><b>Claude</b>：${esc(item.note)}</div>` : ""}
    ${thread}
    ${sources ? `<div>根拠：${sources}</div>` : ""}
    <textarea id="claudeComment" rows="2" placeholder="Claude へのコメント（直してほしいこと・質問の答え）">${esc(r?.comment ?? "")}</textarea>
    <div class="actions">${btn("ok", r?.status === "ok" ? "OK 済み（押すと取り消す）" : "OK にして次へ", r?.status === "ok")}
      ${canUndo ? btn("revert", r?.status === "revert" ? `「${undoLabel}」を取り消す` : undoLabel, r?.status === "revert", item.kind === "add" ? "印だけ付ける。データは Claude があとで消す" : "この項目の値をすぐ前の値に戻す") : ""}
      ${btn("next", "次へ", false)}</div></div>`;
}

function claudeAction(item, act) {
  const items = visibleItems();
  const at = items.findIndex((i) => i.key === `claude:${item.id}`);
  const next = items[at + 1] ?? items.find((i, n) => n !== at) ?? null;
  const was = claudeReply(item)?.status;
  if (act === "ok" || act === "revert") {
    // 線の編集中などに値を書き換えると、編集中の内容と食い違う
    if (editBusy()) return;
    const status = was === act ? "" : act;
    if (claudeCanRevert(item)) {
      if (act === "revert") applyClaudeValues(item, status ? item.before : item.after);
      else if (was === "revert") applyClaudeValues(item, item.after);
    }
    setClaudeReply(item, { status });
    recompute();
  }
  if (act !== "revert" && !(act === "ok" && was === "ok") && next) selectItem(next);
}

function bindClaudeSection(item) {
  if (!item) return;
  $("panel").querySelectorAll("button[data-claude]").forEach((b) => (b.onclick = () => claudeAction(item, b.dataset.claude)));
  const box = $("claudeComment");
  if (box) box.onchange = () => {
    setClaudeReply(item, { comment: box.value.trim() });
    renderTabs();
    renderList();
    updateSaveButton();
  };
}
