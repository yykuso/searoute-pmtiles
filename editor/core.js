// データエディターの処理部（ブラウザでは window.EditorCore、node では module.exports）
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.EditorCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  const NEAR_M = 1000;
  const FAR_M = 500;
  const DRAFT_NAME_RADIUS_M = 300;

  function distanceMeters(a, b) {
    const rad = (x) => (x * Math.PI) / 180;
    const dLat = rad(b[1] - a[1]);
    const dLon = rad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }

  function normalizeName(name) {
    return String(name ?? "").replace(/[（(]/g, "(").replace(/[）)]/g, ")").replace(/\s+/g, "");
  }

  /** 線の港名 name が乗り場名と同じか。「笠岡（伏越）」「壱岐（郷ノ浦）」のように区別を添えた名前は、かっこの外・中のどちらかと同じでもよい（両方にかっこがあれば全体で比べる） */
  function matchesPortName(portName, name) {
    const p = normalizeName(portName);
    const n = normalizeName(name);
    const parts = (s) => s.match(/^(.+)\((.+)\)$/)?.slice(1) ?? [];
    return n !== "" && (p === n || parts(p).includes(n) || parts(n).includes(p));
  }

  function getEndpoints(geometry) {
    let lines = [];
    if (geometry?.type === "LineString") lines = [geometry.coordinates];
    else if (geometry?.type === "MultiLineString") lines = geometry.coordinates;
    lines = (lines ?? []).filter((line) => Array.isArray(line) && line.length > 0);
    if (lines.length === 0) return null;
    const last = lines[lines.length - 1];
    return [lines[0][0], last[last.length - 1]];
  }

  // ---- geojson（QGIS 形式：1 地物 1 行）の読み書き ----

  const FEATURE_PREFIX = '{ "type": "Feature"';

  /** 行単位で保持し、地物ごとに元の行番号を持たせる（書き戻しで差分を最小にする） */
  function parseLayerText(text) {
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text.split(eol);
    const features = [];
    lines.forEach((line, lineIndex) => {
      if (!line.startsWith(FEATURE_PREFIX)) return;
      const body = line.endsWith(",") ? line.slice(0, -1) : line;
      const feature = JSON.parse(body);
      feature.lineIndex = lineIndex;
      features.push(feature);
    });
    return { eol, lines, features };
  }

  const NUM = /-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g;
  const formatCoords = (v) => (Array.isArray(v) ? `[ ${v.map(formatCoords).join(", ")} ]` : v);

  /** 地物 1 行の座標の並びを反転する。数値の文字列表現はそのまま保つ */
  function reverseFeatureLine(line) {
    const coords = readCoordTexts(line);
    const type = /"type": "(\w*LineString)"/.exec(line)[1];
    const reversed =
      type === "LineString" ? [...coords].reverse() : [...coords].reverse().map((part) => [...part].reverse());
    return writeCoordTexts(line, reversed);
  }

  /** 地物 1 行の "coordinates": [ … ] の範囲 */
  function coordsRange(line) {
    const key = '"coordinates": ';
    const start = line.indexOf(key) + key.length;
    let depth = 0;
    let end = start;
    for (; end < line.length; end++) {
      if (line[end] === "[") depth++;
      else if (line[end] === "]" && --depth === 0) {
        end++;
        break;
      }
    }
    return [start, end];
  }

  /** 座標を元の表記の文字列のまま読む（書き戻したときに、さわっていない点の数値が変わらないように） */
  function readCoordTexts(line) {
    const [start, end] = coordsRange(line);
    return JSON.parse(line.slice(start, end).replace(NUM, '"$&"'));
  }

  /** 座標を書き戻す。文字列はそのまま、数値は JavaScript の表記で書く */
  function writeCoordTexts(line, coords) {
    const [start, end] = coordsRange(line);
    return line.slice(0, start) + formatCoords(coords) + line.slice(end);
  }

  /** points のうち p から maxDist 以内でいちばん近い点の番号（平面の距離。なければ -1） */
  function nearestPoint(points, p, maxDist) {
    let best = -1;
    let bestD = maxDist;
    points.forEach((q, i) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d <= bestD) { best = i; bestD = d; }
    });
    return best;
  }

  /** 地物 1 行の "properties": { … } の範囲（文字列中の括弧は数えない） */
  function propertiesRange(line) {
    const key = '"properties": ';
    const start = line.indexOf(key) + key.length;
    let depth = 0;
    let inStr = false;
    for (let i = start; i < line.length; i++) {
      const ch = line[i];
      if (inStr) {
        if (ch === "\\") i++;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) return [start, i + 1];
    }
    throw new Error("properties が見つからない");
  }

  /** QGIS と同じ形（{ "k": v, … }）で properties を書く */
  function formatProperties(props) {
    const body = Object.entries(props).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ");
    return body ? `{ ${body} }` : "{ }";
  }

  /** 地物 1 行の properties の 1 項目を変える（空なら消す、新しい項目は末尾）。ほかの部分の表記は変えない */
  function setLineProperty(line, key, value) {
    const [start, end] = propertiesRange(line);
    const props = JSON.parse(line.slice(start, end));
    if (value === undefined || value === null || value === "") delete props[key];
    else props[key] = value;
    return line.slice(0, start) + formatProperties(props) + line.slice(end);
  }

  // ---- 乗り場マスター ----

  function parsePorts(geojson) {
    return geojson.features.map((f) => ({ ...f.properties, coord: f.geometry.coordinates }));
  }

  function serializePorts(ports) {
    const features = [...ports]
      .sort((a, b) => a.portId.localeCompare(b.portId))
      .map((p) => {
        const properties = { portId: p.portId, name: p.name };
        if (p.placeId) properties.placeId = p.placeId;
        properties.source = p.source;
        if (p.guide) properties.guide = p.guide;
        if (p.info) properties.info = p.info;
        return JSON.stringify({ type: "Feature", properties, geometry: { type: "Point", coordinates: p.coord } });
      });
    return [
      "{",
      '"type": "FeatureCollection",',
      '"name": "ports",',
      '"crs": { "type": "name", "properties": { "name": "urn:ogc:def:crs:OGC:1.3:CRS84" } },',
      '"features": [',
      features.join(",\n"),
      "]",
      "}",
      "",
    ].join("\n");
  }

  /** 地域（都道府県 2 桁 or 国コード 2 文字）の次の乗り場 ID。廃止済みも含めて最大値の次にする */
  function nextPortId(existingIds, region) {
    const prefix = /^\d{2}$/.test(region) ? `JP${region}` : `${String(region).toUpperCase()}00`;
    if (!/^(JP\d{2}|[A-Z]{2}00)$/.test(prefix)) throw new Error(`地域コードが不正: ${region}`);
    let max = 0;
    for (const id of existingIds) if (id.startsWith(prefix)) max = Math.max(max, Number(id.slice(4)));
    if (max >= 999) throw new Error(`${prefix} の連番が 999 を超える`);
    return `${prefix}${String(max + 1).padStart(3, "0")}`;
  }

  /** 乗り場 ID から地域コードを取り出す（JP13005 → "13"、KR00012 → "KR"） */
  function regionOf(portId) {
    return portId.startsWith("JP") ? portId.slice(2, 4) : portId.slice(0, 2);
  }

  // ---- 地名マスター ----

  const PREFECTURES = [
    "", "hokkaido", "aomori", "iwate", "miyagi", "akita", "yamagata", "fukushima", "ibaraki", "tochigi", "gunma",
    "saitama", "chiba", "tokyo", "kanagawa", "niigata", "toyama", "ishikawa", "fukui", "yamanashi", "nagano",
    "gifu", "shizuoka", "aichi", "mie", "shiga", "kyoto", "osaka", "hyogo", "nara", "wakayama",
    "tottori", "shimane", "okayama", "hiroshima", "yamaguchi", "tokushima", "kagawa", "ehime", "kochi", "fukuoka",
    "saga", "nagasaki", "kumamoto", "oita", "miyazaki", "kagoshima", "okinawa",
  ];

  /** 地域コード → 地名 ID の末尾（"23" → "aichi"、"KR" → "kr"） */
  function regionSlug(region) {
    return /^\d{2}$/.test(region) ? PREFECTURES[Number(region)] : String(region).toLowerCase();
  }

  /** 地名 ID の形式：小文字英数字とハイフン、末尾が地域 */
  function isValidPlaceId(placeId, region) {
    return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(placeId) && (!region || placeId.endsWith(`-${regionSlug(region)}`));
  }

  function serializePlaces(places) {
    const sorted = [...places]
      .sort((a, b) => a.placeId.localeCompare(b.placeId))
      // page: 港ページを作る地名の印。true のときだけ書く
      .map((p) => ({ placeId: p.placeId, name: p.name, kind: p.kind, region: p.region, ...(p.page === true ? { page: true } : {}) }));
    return `${JSON.stringify(sorted, null, 2)}\n`;
  }

  /** 地名の確認項目：地名がない・未登録の地名を指す乗り場、乗り場のない地名 */
  function computePlaceIssues(ports, places) {
    const known = new Set(places.map((p) => p.placeId));
    const used = new Set();
    const issues = [];
    for (const p of ports) {
      if (p.placeId) used.add(p.placeId);
      if (!p.placeId || !known.has(p.placeId)) {
        issues.push({
          key: `noplace:${p.portId}`,
          type: "noplace",
          portId: p.portId,
          name: p.name,
          coord: p.coord,
          reasons: [p.placeId ? `未登録の地名 ID：${p.placeId}` : "地名が付いていない"],
          reviewed: false,
        });
      }
    }
    for (const place of places) {
      if (!used.has(place.placeId)) {
        issues.push({
          key: `emptyplace:${place.placeId}`,
          type: "emptyplace",
          placeId: place.placeId,
          name: place.name,
          reasons: ["乗り場がない地名"],
          reviewed: false,
        });
      }
    }
    // ID の形がおかしい（読みが取れず TODO のままなど）・同じ地域に同名の地名がある
    const sameName = new Map();
    for (const place of places) {
      const k = `${place.region}|${place.name}`;
      sameName.set(k, [...(sameName.get(k) ?? []), place.placeId]);
    }
    for (const place of places) {
      const reasons = [];
      if (!isValidPlaceId(place.placeId, place.region)) reasons.push("ID の形が正しくない（読みを付け直す）");
      const twins = sameName.get(`${place.region}|${place.name}`).filter((id) => id !== place.placeId);
      if (twins.length) reasons.push(`同じ地域に同名の地名：${twins.join(", ")}`);
      if (reasons.length) {
        issues.push({ key: `badplace:${place.placeId}`, type: "badplace", placeId: place.placeId, name: place.name, reasons, reviewed: false });
      }
    }
    return issues;
  }

  // ---- 日本に関わるか ----

  const isJapanPortId = (portId) => String(portId).startsWith("JP");

  /**
   * 日本国外で完結するものを見分ける関数を作る。港ページは日本の島・まちが対象なので、確認も日本に関わる分に絞る。
   * - 航路：主な港・条件付きの港に日本の乗り場が 1 つもない（港が空なら判断しない）
   * - 乗り場：日本の乗り場ではなく、日本の乗り場を含む航路にも使われていない
   * - 地名：乗り場がすべて国外完結
   */
  function createForeignOnly({ details, ports }) {
    const japanRelated = new Set();
    for (const d of details.values()) {
      const ids = routePortIds(d);
      if (ids.some(isJapanPortId)) ids.forEach((id) => japanRelated.add(id));
    }
    const portForeign = (portId) => !isJapanPortId(portId) && !japanRelated.has(portId);
    const portsByPlace = new Map();
    for (const p of ports) if (p.placeId) portsByPlace.set(p.placeId, [...(portsByPlace.get(p.placeId) ?? []), p.portId]);
    return {
      route(detail) {
        const ids = routePortIds(detail);
        return ids.length > 0 && !ids.some(isJapanPortId);
      },
      port: portForeign,
      place(placeId) {
        const ids = portsByPlace.get(placeId) ?? [];
        return ids.length > 0 && ids.every(portForeign);
      },
    };
  }

  // ---- 航路の詳細データ ----

  /** details の項目の並び（既存ファイルの並びに合わせる。新しい項目はこの順で差し込む） */
  const DETAIL_FIELD_ORDER = [
    "businessName", "routeName", "portIds", "altPorts", "url", "info", "note", "freq", "freqInfo",
    "car", "bike", "bicycle", "shipName", "durationInfo", "description", "wikipedia", "status", "closedDate", "memo", "bbox", "lastChecked",
  ];

  const isEmptyValue = (v) => v === undefined || v === null || v === "";

  /** 地図の線（geojson）にも持っていて、details と揃えておく項目。地図の表示は geojson、一覧は details から作られる */
  const LINE_SYNC_FIELDS = ["businessName", "routeName", "freq", "car", "bike", "bicycle", "note"];

  /** 線ごとに値が違ってよい項目。details には線をまとめた値を持つ（同じ航路でもフェリーと高速船で積めるものが違う） */
  const LINE_SUMMARY_FIELDS = ["freq", "car", "bike", "bicycle", "note"];

  /** 項目の線ごとの値（重複を除く）。空は null */
  const lineValues = (features, field) =>
    [...new Set(features.map((f) => (isEmptyValue(f.properties[field]) ? null : f.properties[field])))];

  /** 線ごとに値を変えている項目か */
  const lineFieldVaries = (features, field) => LINE_SUMMARY_FIELDS.includes(field) && lineValues(features, field).length > 1;

  /**
   * 線の値を details 用にまとめる。1 本でも当てはまれば可とする、ゆるい側に寄せる。
   * freq・車・バイク・自転車は最大値（未記入の線は無視）。note は、通常運航の線があれば通常、なければ季節運航、全部運休なら運休。
   */
  function summarizeLines(features, field) {
    const values = lineValues(features, field);
    if (field === "note") {
      if (values.includes(null)) return null;
      return values.find((v) => v !== "suspend") ?? "suspend";
    }
    const known = values.filter((v) => v !== null).map(Number);
    return known.length ? Math.max(...known) : null;
  }

  /**
   * 線と details で値が違う項目。[{ field, detail, lines: [線の値…], expected }]
   * 線ごとに値が違ってよい項目は、線をまとめた値と比べる。
   */
  function lineDiffs(features, detail) {
    if (!detail || !features.length) return [];
    const out = [];
    for (const field of LINE_SYNC_FIELDS) {
      const want = isEmptyValue(detail[field]) ? null : detail[field];
      const values = lineValues(features, field);
      if (lineFieldVaries(features, field)) {
        const expected = summarizeLines(features, field);
        if (expected !== want) out.push({ field, detail: want, lines: values, expected });
      } else if (values.some((v) => v !== want)) out.push({ field, detail: want, lines: values, expected: values.length === 1 ? values[0] : undefined });
    }
    return out;
  }

  /** 項目を設定した新しい details を返す。空なら消す。既存の項目は位置を保ち、新しい項目は DETAIL_FIELD_ORDER の位置に入れる */
  function setDetailField(detail, key, value) {
    const src = detail ?? {};
    if (isEmptyValue(value) || (Array.isArray(value) && value.length === 0 && key !== "portIds")) {
      const { [key]: _drop, ...rest } = src;
      return rest;
    }
    if (key in src) return { ...src, [key]: value };
    const rank = DETAIL_FIELD_ORDER.indexOf(key);
    const out = {};
    let placed = false;
    for (const [k, v] of Object.entries(src)) {
      const r = DETAIL_FIELD_ORDER.indexOf(k);
      if (!placed && rank !== -1 && r !== -1 && r > rank) { out[key] = value; placed = true; }
      out[k] = v;
    }
    if (!placed) out[key] = value;
    return out;
  }

  /** Wikipedia の行の一覧を保存用にする。title も url も空の行は捨て、title・url の順にそろえる（ほかのキーはその後ろ） */
  function normalizeWikiList(list) {
    const out = [];
    for (const w of list ?? []) {
      const title = String(w?.title ?? "").trim();
      const url = String(w?.url ?? "").trim();
      if (!title && !url) continue;
      const e = {};
      if (title) e.title = title;
      if (url) e.url = url;
      for (const [k, v] of Object.entries(w)) if (k !== "title" && k !== "url") e[k] = v;
      out.push(e);
    }
    return out;
  }

  function computeBbox(features) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    const visit = (c) => {
      if (typeof c[0] === "number") {
        b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]);
        b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]);
      } else c.forEach(visit);
    };
    for (const f of features) if (f.geometry?.coordinates) visit(f.geometry.coordinates);
    return b[0] === Infinity ? null : b;
  }

  /** "YYYY-MM-DD" から today（同じ形式）までの日数。日付がなければ null */
  function daysSince(date, today) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return null;
    return Math.round((Date.parse(today) - Date.parse(date)) / 86400000);
  }

  /** url-health-report.json を "layer/routeId" -> 結果 の Map にする */
  function indexUrlReport(report) {
    const m = new Map();
    for (const r of report?.results ?? []) m.set(routeKey(String(r.layer).replace(/^details\//, ""), r.routeId), r);
    return m;
  }

  /**
   * 全航路の一覧と、機械的に分かる問題点。
   * reviewed は「確認日が staleDays 日以内」。問題点は problems、直すとは限らない確認事項は hints に入れる。
   */
  function computeRouteItems({ layers, details, urlReport, today, staleDays = 180 }) {
    const byRoute = new Map();
    for (const l of layers) {
      for (const f of l.features) {
        const key = routeKey(l.layer, f.properties.routeId);
        if (!byRoute.has(key)) byRoute.set(key, { layer: l.layer, routeId: String(f.properties.routeId), features: [] });
        byRoute.get(key).features.push(f);
      }
    }
    for (const key of details.keys()) {
      if (!byRoute.has(key)) {
        const [layer, routeId] = key.split("/");
        byRoute.set(key, { layer, routeId, features: [] });
      }
    }
    const urls = indexUrlReport(urlReport);
    const items = [];
    for (const [key, r] of byRoute) {
      const d = details.get(key);
      const problems = [];
      const hints = [];
      // 廃止した航路は線を消して詳細だけ残す決まりなので、問題点は見ない
      const closed = d?.status === "closed";
      if (!d) problems.push("詳細データがない");
      if (!r.features.length && !closed) problems.push("線がない");
      if (d && !closed) {
        const empty = ["businessName", "routeName", "url", "freq"].filter((k) => isEmptyValue(d[k]));
        if (empty.length) problems.push(`空の項目：${empty.join(", ")}`);
        if (!(d.portIds ?? []).length) problems.push("主な港がない");
        const bbox = computeBbox(r.features);
        if (bbox && (!Array.isArray(d.bbox) || d.bbox.some((v, i) => Math.abs(v - bbox[i]) > 1e-9))) problems.push("bbox が線と合わない");
        const u = urls.get(key);
        if (u && !u.ok && u.url === d.url) problems.push(`URL に届かない（${u.status ?? u.error ?? "不明"}）`);
        // 名前は揃っているべきなので問題。便数・車などは詳細が線よりゆるいまとめなので、違っても確認にとどめる
        const fields = lineDiffs(r.features, d).map((x) => x.field);
        const names = fields.filter((k) => !LINE_SUMMARY_FIELDS.includes(k));
        const loose = fields.filter((k) => LINE_SUMMARY_FIELDS.includes(k));
        if (names.length) problems.push(`名前が線と違う：${names.join(", ")}`);
        if (loose.length) hints.push(`確認：詳細が線のまとめと合わない（${loose.join(", ")}）`);
        if (isEmptyValue(d.lastChecked)) problems.push("確認日がない");
      }
      const age = daysSince(d?.lastChecked, today);
      items.push({
        key: `route:${key}`,
        type: "route",
        layer: r.layer,
        routeId: r.routeId,
        name: d ? `${d.businessName ?? ""} ${d.routeName ?? ""}`.trim() : r.features[0]?.properties.portName1 ?? "",
        businessName: d?.businessName,
        routeName: d?.routeName,
        lastChecked: d?.lastChecked ?? null,
        problems,
        hints,
        reasons: closed ? [`廃止 ${d.closedDate ?? ""}`.trim(), ...problems] : [...(d?.lastChecked ? [`確認日 ${d.lastChecked}（${age} 日前）`] : []), ...problems, ...hints],
        reviewed: closed || (age !== null && age <= staleDays),
      });
    }
    // 確認日が古い順（なしが先頭）、同じなら layer・routeId 順
    items.sort((a, b) => (a.lastChecked ?? "").localeCompare(b.lastChecked ?? "") || a.layer.localeCompare(b.layer) || a.routeId.localeCompare(b.routeId, undefined, { numeric: true }));
    return items;
  }

  // ---- 確認リスト ----

  const routeKey = (layer, routeId) => `${layer}/${routeId}`;

  /** 航路が使う乗り場 ID（通常の portIds と条件付きの altPorts） */
  function routePortIds(detail) {
    const ports = Array.isArray(detail?.portIds) ? detail.portIds : [];
    const alts = Array.isArray(detail?.altPorts) ? detail.altPorts : [];
    return [...ports, ...alts.map((a) => a?.portId)];
  }

  /** 「JSON で編集」の反映前の形の検査。画面や再計算が壊れる形なら理由を返す（問題なければ ""） */
  function detailShapeError(d) {
    if (d.portIds !== undefined && !Array.isArray(d.portIds)) return "portIds は配列にしてください";
    if (d.altPorts !== undefined && (!Array.isArray(d.altPorts) || d.altPorts.some((a) => a === null || typeof a !== "object"))) return "altPorts は { portId, note } の配列にしてください";
    if (d.wikipedia !== undefined && !Array.isArray(d.wikipedia)) return "wikipedia は配列にしてください";
    return "";
  }

  const FILTER_FIELDS = [["car", "車"], ["bike", "バイク"], ["bicycle", "自転車"]];
  const ON_LINE_M = 1; // 枝線の端が、ほかの線に乗っているとみなす距離

  /** 点から線までの最短距離（m）。近い距離だけ正確ならよいので平面で近似する */
  function distanceToLine(p, geometry) {
    const kx = 111320 * Math.cos((p[1] * Math.PI) / 180);
    const ky = 110574;
    let min = Infinity;
    for (const path of geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates) {
      for (let i = 1; i < path.length; i++) {
        const ax = (path[i - 1][0] - p[0]) * kx, ay = (path[i - 1][1] - p[1]) * ky;
        const dx = (path[i][0] - path[i - 1][0]) * kx, dy = (path[i][1] - path[i - 1][1]) * ky;
        const len2 = dx * dx + dy * dy;
        const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
        min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy));
      }
    }
    return min;
  }

  /**
   * 枝線の端（同じ航路のほかの線の上から始まる端）から線をたどり、name の港に端が着く線まで行けるか。
   * 着いたとみなすのは、港名の合う乗り場のそば（1km）か、線の港名が name の端で、航路の乗り場のそば（500m。乗り場名と表記が違う場合）。
   * @param usable たどってよい線の条件
   */
  function reachesPort(feature, coord, name, routeFeatures, routePorts, usable = () => true) {
    const near = (e, max, test) => routePorts.some((p) => test(p) && distanceMeters(e, p.coord) <= max);
    const arrives = (f, e, end) => near(e, NEAR_M, (p) => matchesPortName(p.name, name)) ||
      (normalizeName(f.properties[end === 0 ? "portName1" : "portName2"]) === normalizeName(name) && near(e, FAR_M, () => true));
    const rest = new Set(routeFeatures.filter((f) => f !== feature && usable(f) && getEndpoints(f.geometry)));
    const touches = (pt, f) => distanceToLine(pt, f.geometry) <= ON_LINE_M;
    const queue = [];
    const take = (test) => { for (const f of rest) if (test(f)) { rest.delete(f); queue.push(f); } };
    take((f) => touches(coord, f));
    while (queue.length) {
      const f = queue.pop();
      const ends = getEndpoints(f.geometry);
      if (ends.some((e, end) => arrives(f, e, end))) return true;
      take((g) => ends.some((e) => touches(e, g)) || getEndpoints(g.geometry).some((e) => touches(e, f)));
    }
    return false;
  }

  /**
   * @param {{ layers: {layer, features}[], details: Map<string, object>, ports: object[], reviewed: object }} data
   * @returns 確認項目の配列（type: endpoint | draft | unused | single）
   */
  function computeIssues({ layers, details, ports, reviewed = {}, extraUsed = new Set() }) {
    const portById = new Map(ports.map((p) => [p.portId, p]));
    const issues = [];
    const used = new Set(extraUsed); // 周遊船の乗り場など、航路以外から使われているもの
    const endpointNamesNear = new Map(); // draft portId -> Set(name)

    for (const { layer, features } of layers) {
      const byRoute = new Map();
      for (const f of features) {
        if (!byRoute.has(f.properties.routeId)) byRoute.set(f.properties.routeId, []);
        byRoute.get(f.properties.routeId).push(f);
      }
      for (const feature of features) {
        const { routeId, lineId } = feature.properties;
        const detail = details.get(routeKey(layer, routeId));
        // 条件付きの港（altPorts）も線の端点になりうるので照合の対象に含める
        const routePorts = routePortIds(detail).map((id) => portById.get(id)).filter(Boolean);
        routePorts.forEach((p) => used.add(p.portId));
        const ends = getEndpoints(feature.geometry);
        if (!ends) continue;
        ends.forEach((coord, end) => {
          const name = feature.properties[end === 0 ? "portName1" : "portName2"];
          const ranked = routePorts
            .map((p) => ({ p, d: distanceMeters(coord, p.coord) }))
            .sort((a, b) => a.d - b.d);
          const assigned = ranked[0];
          const atNamedPort = assigned && assigned.d <= NEAR_M && matchesPortName(assigned.p.name, name);
          // 主線から分かれるところだけを描いた枝線。端は港になくてよい
          const isBranch = !atNamedPort && reachesPort(feature, coord, name, byRoute.get(routeId), routePorts);
          if (!isBranch && assigned && assigned.p.source === "draft" && assigned.d <= DRAFT_NAME_RADIUS_M) {
            if (!endpointNamesNear.has(assigned.p.portId)) endpointNamesNear.set(assigned.p.portId, new Set());
            endpointNamesNear.get(assigned.p.portId).add(name);
          }
          const reasons = [];
          if (isBranch) {
            const cut = FILTER_FIELDS.filter(([k]) => Number(feature.properties[k]) === 1 &&
              !reachesPort(feature, coord, name, byRoute.get(routeId), routePorts, (f) => Number(f.properties[k]) === 1));
            if (cut.length) reasons.push(`${cut.map(([, label]) => label).join("・")}で絞り込むと「${name}」まで線がつながらない（港から描く）`);
          } else if (!assigned || assigned.d > NEAR_M) {
            reasons.push("端点の近く（1km 以内）に航路の乗り場がない");
          } else {
            if (!atNamedPort) {
              const rival = ports.find(
                (p) =>
                  p !== assigned.p &&
                  normalizeName(p.name) === normalizeName(name) &&
                  distanceMeters(coord, p.coord) <= NEAR_M &&
                  !(detail?.portIds ?? []).includes(p.portId),
              );
              if (rival) reasons.push(`近くに同名の ${rival.portId} ${rival.name} があるが航路に入っていない`);
              if (assigned.d > FAR_M) reasons.push(`照合先まで ${Math.round(assigned.d)}m で名前も違う`);
            }
          }
          if (reasons.length === 0) return;
          const key = `endpoint:${layer}/${routeId}/${lineId}/${end}`;
          issues.push({
            key,
            type: "endpoint",
            layer,
            routeId,
            lineId,
            end,
            name,
            coord,
            assignedPortId: assigned?.p.portId ?? null,
            reasons,
            reviewed: Boolean(reviewed[key]),
          });
        });
      }
    }

    for (const p of ports) {
      if (p.source === "draft") {
        const names = [...(endpointNamesNear.get(p.portId) ?? [])].filter(
          (n) => normalizeName(n) !== normalizeName(p.name),
        );
        const key = `draft:${p.portId}`;
        issues.push({
          key,
          type: "draft",
          portId: p.portId,
          coord: p.coord,
          name: p.name,
          reasons: names.length ? [`端点の港名が違う：${names.join(" / ")}`] : ["位置が仮置き"],
          priority: names.length ? 0 : 1,
          reviewed: Boolean(reviewed[key]),
        });
      }
      if (!used.has(p.portId)) {
        const key = `unused:${p.portId}`;
        issues.push({
          key,
          type: "unused",
          portId: p.portId,
          coord: p.coord,
          name: p.name,
          reasons: [`どの航路からも使われていない（${p.source}）`],
          reviewed: Boolean(reviewed[key]),
        });
      }
    }

    for (const { layer, features } of layers) {
      const routeIds = [...new Set(features.map((f) => f.properties.routeId))];
      for (const routeId of routeIds) {
        const detail = details.get(routeKey(layer, routeId));
        if (!detail || (detail.portIds ?? []).length >= 2) continue;
        const key = `single:${layer}/${routeId}`;
        issues.push({
          key,
          type: "single",
          layer,
          routeId,
          name: detail.routeName,
          reasons: [`乗り場が ${(detail.portIds ?? []).length} 件だけ`],
          reviewed: Boolean(reviewed[key]),
        });
      }
    }

    const order = { endpoint: 0, draft: 1, single: 2, unused: 3 };
    return issues.sort(
      (a, b) => order[a.type] - order[b.type] || (a.priority ?? 0) - (b.priority ?? 0),
    );
  }

  /** details の JSON テキストを読む。オブジェクト以外（配列・null・数値など）は受け付けない */
  function parseDetailJson(text) {
    let value;
    try {
      value = JSON.parse(text);
    } catch (e) {
      return { ok: false, error: `JSON として読めません：${e.message}` };
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "{ ... } の形（オブジェクト）で書いてください" };
    return { ok: true, value };
  }

  /** 航路の複製用の次の ID。baseId の末尾 2 桁を除いた接頭辞が同じ ID の、末尾 2 桁の最大 + 1（文字列で返す） */
  function nextRouteId(allRouteIds, baseId) {
    const base = String(baseId);
    const prefix = base.slice(0, -2);
    let max = 0;
    for (const raw of allRouteIds) {
      const id = String(raw);
      if (id.length === base.length && id.startsWith(prefix) && /^\d{2}$/.test(id.slice(-2))) max = Math.max(max, Number(id.slice(-2)));
    }
    if (max >= 99) throw new Error(`${prefix}xx の ID が 99 を超えます`);
    return prefix + String(max + 1).padStart(2, "0");
  }

  return {
    parseDetailJson,
    detailShapeError,
    nextRouteId,
    distanceMeters,
    normalizeName,
    getEndpoints,
    parseLayerText,
    reverseFeatureLine,
    readCoordTexts,
    writeCoordTexts,
    nearestPoint,
    setLineProperty,
    LINE_SYNC_FIELDS,
    LINE_SUMMARY_FIELDS,
    lineDiffs,
    lineFieldVaries,
    summarizeLines,
    parsePorts,
    serializePorts,
    nextPortId,
    regionOf,
    computeIssues,
    matchesPortName,
    routeKey,
    routePortIds,
    PREFECTURES,
    regionSlug,
    isValidPlaceId,
    serializePlaces,
    computePlaceIssues,
    DETAIL_FIELD_ORDER,
    setDetailField,
    normalizeWikiList,
    computeBbox,
    daysSince,
    computeRouteItems,
    isJapanPortId,
    createForeignOnly,
  };
});
