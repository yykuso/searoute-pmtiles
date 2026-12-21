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
    await load(root);
  } catch (e) {
    if (e.name !== "AbortError") { console.error(e); alert(`読み込みに失敗：${e.message}`); }
  }
};

$("reload").onclick = async () => {
  if (!state.root) return;
  if (dirtyCount() && !confirm(`保存していない変更（${dirtyCount()} ファイル）を捨てて読み込み直しますか？`)) return;
  try { await load(state.root); } catch (e) { console.error(e); alert(`読み込みに失敗：${e.message}`); }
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
$("stale").onchange = () => { if (state.root) recompute(); };
initSplitters();
