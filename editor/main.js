// 読み込み時に実行する処理（イベントの登録・初期描画）はここにまとめる
map.addControl(new maplibregl.NavigationControl(), "top-right");
map.addControl(new maplibregl.ScaleControl(), "bottom-left");
$("bg").onclick = () => {
  const i = BACKGROUNDS.findIndex((b) => b.id === state.bg);
  setBackground(BACKGROUNDS[(i + 1) % BACKGROUNDS.length].id);
};
$("open").onclick = async () => {
  if (!window.showDirectoryPicker) { alert("このブラウザはフォルダの読み書きに対応していません（Chrome / Edge を使ってください）"); return; }
  try {
    const root = await window.showDirectoryPicker({ mode: "readwrite" });
    // 選ぶ画面はボタンを押した直後でないと開けないので、確かめるのは選んだあと
    if (!confirmDiscard()) return;
    await load(root);
  } catch (e) {
    if (e.name !== "AbortError") { console.error(e); alert(`読み込みに失敗：${e.message}`); }
  }
};

$("reload").onclick = async () => {
  if (!state.root) return;
  if (!confirmDiscard()) return;
  try {
    const before = problemCounts();
    await reloadRules();
    if (!(await load(state.root))) return;
    const after = problemCounts();
    status(`読み直しました（${new Date().toLocaleTimeString("ja-JP")}）。問題：${PROBLEM_TABS.map(([, label], i) => `${label} ${before[i] === after[i] ? "" : `${before[i]} → `}${after[i]} 件`).join("・")}`);
  } catch (e) { console.error(e); alert(`読み込みに失敗：${e.message}`); }
};
$("save").onclick = save;
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); }
  if (e.key === "Escape" && state.addMode) toggleAddMode(false);
  if (e.key === "Escape" && state.edit) endLineEdit();
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !typing && lineHistory.length) { e.preventDefault(); undoLineEdit(); }
});
window.addEventListener("beforeunload", (e) => { if (dirtyCount()) { e.preventDefault(); e.returnValue = ""; } });
$("q").oninput = renderList;
$("showReviewed").onchange = renderList;
$("showForeign").onchange = () => { renderTabs(); renderList(); };
renderTabs();
$("layerFilter").innerHTML += LAYERS.map((l) => `<option>${l}</option>`).join("");
$("layerFilter").onchange = renderList;
$("kindFilter").onchange = (e) => { state.issueKind = e.target.value; renderList(); };
$("stale").onchange = () => { if (state.root) recompute(); };
initSplitters();
