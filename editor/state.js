const C = window.EditorCore;
const LAYERS = ["seaRoute", "seaRoute_limited", "seaRoute_international", "seaRoute_KR"];
// 上の段は「航路」「周遊船」「港」「地名」。それぞれ最初は全件の一覧で、下の段で問題の種類に絞り込む
const MAIN_TABS = [
  { id: "routes", label: "航路", filters: [
    { id: "route", label: "すべて" },
    { id: "routeStale", label: "確認日が古い" },
    { id: "routeIssue", label: "問題あり" },
    { id: "url", label: "URL" },
    { id: "endpoint", label: "端点の照合" },
    { id: "single", label: "乗り場 1 件" },
  ] },
  { id: "cruises", label: "周遊船", filters: [{ id: "cruiseAll", label: "すべて" }, { id: "cruiseStale", label: "確認日が古い" }, { id: "cruiseIssue", label: "問題あり" }, { id: "cruiseMemo", label: "メモあり" }] },
  { id: "ports", label: "港", filters: [
    { id: "portAll", label: "すべて" },
    { id: "draftName", label: "draft 名前" },
    { id: "draft", label: "draft 位置" },
    { id: "unused", label: "未使用" },
  ] },
  { id: "places", label: "地名", filters: [{ id: "place", label: "すべて" }, { id: "noplace", label: "要確認" }] },
];
const ROUTE_TABS = MAIN_TABS[0].filters.map((f) => f.id);
const CRUISE_TABS = MAIN_TABS[1].filters.map((f) => f.id);
// 全件の一覧（確認済みでも隠さない。タブの数字は全件数）
const LIST_TABS = ["route", "url", "portAll", "place", "cruiseAll", "cruiseIssue", "cruiseMemo"];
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
  issues: [],
  routeItems: [],
  closed: [],            // 廃止した航路の線（geojson/<layer>_closed.geojson。表示だけ）
  urlReport: null,       // url-health-report.json（あれば）
  main: "routes",
  tab: "route",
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
