const C = window.EditorCore;
const LAYERS = ["seaRoute", "seaRoute_limited", "seaRoute_international", "seaRoute_overseas"];
// 上の段は「航路」「周遊船」「港」「地名」。どれも「すべて」「問題あり」（と「確認日が古い・なし」）で、問題の細かい種類は「問題あり」の中で選ぶ
const MAIN_TABS = [
  { id: "routes", label: "航路", filters: [{ id: "route", label: "すべて" }, { id: "routeIssue", label: "問題あり" }, { id: "routeStale", label: "確認日が古い・なし" }] },
  { id: "cruises", label: "周遊船", filters: [{ id: "cruiseAll", label: "すべて" }, { id: "cruiseIssue", label: "問題あり" }, { id: "cruiseStale", label: "確認日が古い・なし" }, { id: "cruiseMemo", label: "メモあり" }] },
  { id: "ports", label: "港", filters: [{ id: "portAll", label: "すべて" }, { id: "portIssue", label: "問題あり" }] },
  { id: "places", label: "地名", filters: [{ id: "place", label: "すべて" }, { id: "placeIssue", label: "問題あり" }] },
  { id: "claude", label: "Claude確認", filters: [{ id: "claudeOpen", label: "未確認" }, { id: "claudeDone", label: "返事済み" }, { id: "claudeAll", label: "すべて" }] },
];
// Claude確認の項目の種類
const CLAUDE_KINDS = [["change", "変更"], ["add", "追加"], ["ask", "質問"], ["skip", "見送り"]];
// 「問題あり」の中の種類（項目の kinds と照らす）
const ISSUE_KINDS = {
  routeIssue: [["url", "URL に届かない"], ["endpoint", "端点の照合"], ["port", "主な港が足りない"], ["data", "データの不足・食い違い"]],
  portIssue: [["draftName", "仮置き（港名も違う）"], ["draft", "仮置き（位置）"], ["unused", "未使用"]],
  claudeOpen: CLAUDE_KINDS,
  claudeDone: CLAUDE_KINDS,
  claudeAll: CLAUDE_KINDS,
};
// 全件の一覧（確認済みでも隠さない。タブの数字は全件数）
const LIST_TABS = ["route", "portAll", "place", "cruiseAll", "cruiseIssue", "cruiseMemo"];
const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD（ローカル時刻）

const state = {
  root: null,
  layers: [],            // { layer, eol, lines, features, dirty }
  details: new Map(),    // "layer/routeId" -> detail
  dirtyDetails: new Set(),
  cruises: new Map(),    // cruiseId -> 周遊船の detail（details/seaRoute_cruise/*.json）
  cruiseDirty: new Set(),
  cruiseGeojsonText: "", // 読み込んだとき（保存後は書いたとき）の geojson/seaRoute_cruise.geojson
  newCruises: new Set(), // 読み込んだあとに作った周遊船（間違えて作ったときだけ削除できる）
  cruiseItems: [],       // 周遊船タブの一覧の項目（CruiseCore.cruiseItems）
  ports: [],
  portsDirty: false,
  review: { reviewed: {} },
  reviewDirty: false,
  retired: [],           // 削除した乗り場 ID（再利用しない）
  retiredDirty: false,
  places: [],            // 地名マスター { placeId, name, kind, region }
  placesDirty: false,
  claudeItems: [],       // tools/review/items.json（Claude が書く。読むだけ）
  claudeReplies: {},     // tools/review/replies.json（項目 id -> 返事）
  claudeDirty: false,
  issues: [],
  routeItems: [],
  closed: [],            // 廃止した航路の線（geojson/<layer>_closed.geojson。表示だけ）
  urlReport: null,       // url-health-report.json（あれば）
  main: "routes",
  tab: "route",
  issueKind: "",         // 「問題あり」で選んでいる種類（ISSUE_KINDS。空はすべて）
  selectedKey: null,
  // 編集欄に出している 1 件。{ kind: "route", layer, routeId, lineIndex } | { kind: "cruise", cruiseId } | { kind: "port", portId } | { kind: "place", placeId }
  view: null,
  prevView: null,        // 1 つ前に開いていたもの（「← … に戻る」で入れ替える）
  jsonEdit: null,         // 「JSON で編集」中の { id, text, error }
  addMode: false,         // false | "main" | "alt"（航路に乗り場を追加）| "cruisePort"（周遊船の乗り場を選ぶ）| "newCruise"（乗り場を選んで周遊船を作る）
  edit: null,            // 形を編集中の線 { layer, lineIndex, routeId, multi, parts }
  bg: "photo",
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const portById = () => new Map(state.ports.map((p) => [p.portId, p]));

// ---------------- 編集欄に出すもの（view） ----------------

const KIND_COLORS = { route: "#2563eb", cruise: "#dc2626", port: "#059669", place: "#7c3aed" };
const CLAUDE_COLOR = "#d97706";
const KIND_NAMES = { route: "航路", cruise: "周遊船", port: "港", place: "地名" };
const routeView = () => (state.view?.kind === "route" ? state.view : null);

/** 同じものを指しているか（航路の線の選択 lineIndex は見ない） */
function sameView(a, b) {
  if (!a || !b) return !a && !b;
  if (a.kind !== b.kind) return false;
  if (a.kind === "route") return a.layer === b.layer && String(a.routeId) === String(b.routeId);
  if (a.kind === "cruise") return a.cruiseId === b.cruiseId;
  if (a.kind === "port") return a.portId === b.portId;
  return a.placeId === b.placeId;
}

/** 戻るの文言用：航路「大阪～新門司」／周遊船「…」／乗り場「JP27019 大阪南港」／地名「横浜」 */
function viewLabel(view) {
  if (!view) return "";
  if (view.kind === "route") {
    const d = state.details.get(C.routeKey(view.layer, view.routeId));
    return `航路「${d?.routeName || `${view.layer} / ${view.routeId}`}」`;
  }
  if (view.kind === "cruise") return `周遊船「${state.cruises.get(view.cruiseId)?.cruiseName || view.cruiseId}」`;
  if (view.kind === "port") {
    const p = state.ports.find((x) => x.portId === view.portId);
    return `乗り場「${p ? `${p.portId} ${p.name}` : view.portId}」`;
  }
  return `地名「${state.places.find((pl) => pl.placeId === view.placeId)?.name || view.placeId}」`;
}
