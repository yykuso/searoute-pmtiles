const C = window.EditorCore;
const LAYERS = ["seaRoute", "seaRoute_limited", "seaRoute_international", "seaRoute_KR"];
// 上の段は「航路」「港」。それぞれ最初は全件の一覧で、下の段で問題の種類に絞り込む
const MAIN_TABS = [
  { id: "routes", label: "航路", filters: [
    { id: "route", label: "すべて" },
    { id: "routeStale", label: "確認日が古い" },
    { id: "routeIssue", label: "問題あり" },
    { id: "url", label: "URL" },
    { id: "endpoint", label: "端点の照合" },
    { id: "single", label: "乗り場 1 件" },
  ] },
  { id: "ports", label: "港", filters: [
    { id: "portAll", label: "すべて" },
    { id: "draftName", label: "draft 名前" },
    { id: "draft", label: "draft 位置" },
    { id: "unused", label: "未使用" },
    { id: "noplace", label: "地名の確認" },
    { id: "place", label: "地名一覧" },
  ] },
];
const ROUTE_TABS = MAIN_TABS[0].filters.map((f) => f.id);
// 全件の一覧（確認済みでも隠さない。タブの数字は全件数）
const LIST_TABS = ["route", "url", "portAll", "place"];
const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD（ローカル時刻）

const state = {
  root: null,
  layers: [],            // { layer, eol, lines, features, dirty }
  details: new Map(),    // "layer/routeId" -> detail
  dirtyDetails: new Set(),
  cruises: new Map(),    // cruiseId -> 周遊船の detail（details/seaRoute_cruise/*.json）
  cruiseDirty: new Set(),
  cruiseGeojsonText: "", // 読み込んだときの geojson/seaRoute_cruise.geojson
  ports: [],
  portsDirty: false,
  review: { reviewed: {} },
  reviewDirty: false,
  retired: [],           // 削除した乗り場 ID（再利用しない）
  retiredDirty: false,
  places: [],            // 地名マスター { placeId, name, kind, region }
  placesDirty: false,
  placeId: null,         // 選択中の地名
  issues: [],
  routeItems: [],
  closed: [],            // 廃止した航路の線（geojson/<layer>_closed.geojson。表示だけ）
  urlReport: null,       // url-health-report.json（あれば）
  main: "routes",
  tab: "route",
  selectedKey: null,
  route: null,           // { layer, routeId, lineIndex? }
  portId: null,
  addMode: false,
  edit: null,            // 形を編集中の線 { layer, lineIndex, routeId, multi, parts }
  bg: "photo",
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const portById = () => new Map(state.ports.map((p) => [p.portId, p]));
