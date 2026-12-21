// 周遊船データの検証・点の作成・採番・項目の差し込み（ブラウザでは window.CruiseCore、node では module.exports）
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CruiseCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  const KEY_ORDER = [
    "businessName", "cruiseName", "portId", "port", "water", "url", "season", "courses",
    "shipName", "info", "wikipedia", "color", "status", "closedDate", "memo", "lastChecked",
  ];
  const COURSE_KEYS = ["name", "durationInfo", "fare", "spots", "season"];
  const WATER = new Set(["sea", "lake", "river"]);
  // CR + 乗り場 ID と同じ地域コード（国内 JP + 都道府県 2 桁、海外 国コード + 00）+ 連番 3 桁。例 CRJP04001、CRKR00001
  const CRUISE_ID = /^CR(JP(0[1-9]|[1-3]\d|4[0-7])|(?!JP)[A-Z]{2}00)\d{3}$/;

  /** details 1 件の問題点を文字列の配列で返す（portIds は .has を持つ Set / Map） */
  function validateCruise(cruiseId, d, portIds) {
    const errors = [];
    if (!CRUISE_ID.test(cruiseId)) errors.push("cruiseId の形式（CR + 地域コード + 連番 3 桁）");
    for (const key of Object.keys(d)) if (!KEY_ORDER.includes(key)) errors.push(`未知の項目 ${key}`);
    for (const key of ["businessName", "cruiseName", "water", "url", "lastChecked"]) {
      if (typeof d[key] !== "string" || d[key] === "") errors.push(`${key} が空`);
    }
    if (d.water && !WATER.has(d.water)) errors.push(`water が不正 ${d.water}`);
    if (d.portId && d.port) errors.push("portId と port の両方がある");
    if (!d.portId && !d.port) errors.push("portId も port もない");
    if (d.portId && !portIds.has(d.portId)) errors.push(`portId ${d.portId} が乗り場マスターにない`);
    if (d.port && (typeof d.port !== "object" || typeof d.port.name !== "string" || !d.port.name)) errors.push("port.name が空");
    if (d.courses !== undefined && !Array.isArray(d.courses)) errors.push("courses が配列でない");
    else if (!Array.isArray(d.courses) || d.courses.length === 0) errors.push("courses が空");
    else d.courses.forEach((c, i) => {
      if (c === null || typeof c !== "object" || Array.isArray(c)) { errors.push(`courses[${i}] がオブジェクトでない`); return; }
      if (typeof c.name !== "string" || !c.name) errors.push(`courses[${i}].name が空`);
      for (const key of Object.keys(c)) if (!COURSE_KEYS.includes(key)) errors.push(`courses[${i}] に未知の項目 ${key}`);
      if (c.spots && (!Array.isArray(c.spots) || c.spots.length === 0)) errors.push(`courses[${i}].spots が空`);
    });
    if (d.lastChecked && !/^\d{4}-\d{2}-\d{2}$/.test(d.lastChecked)) errors.push("lastChecked の形式");
    return errors;
  }

  // 点に持たせる詳細（ピンを押したときに details を読みに行かずにドロワーを出すため）。入れ子はベクタータイルに入らないので JSON 文字列にする
  const FEATURE_TEXT_KEYS = ["water", "url", "season", "shipName", "info"];
  const FEATURE_JSON_KEYS = ["courses", "wikipedia"];

  /** 点の地物を作る。乗り場が未登録・廃止なら null。coordOf(portId) は [lon, lat] か undefined */
  function cruiseFeature(cruiseId, d, coordOf) {
    if (d.status === "closed" || !d.portId) return null;
    const coordinates = coordOf(d.portId);
    if (!coordinates) return null;
    const properties = { cruiseId, businessName: d.businessName, cruiseName: d.cruiseName, portId: d.portId };
    for (const key of FEATURE_TEXT_KEYS) if (d[key]) properties[key] = d[key];
    for (const key of FEATURE_JSON_KEYS) if (d[key]?.length) properties[key] = JSON.stringify(d[key]);
    if (d.color) properties.color = d.color;
    return { type: "Feature", properties, geometry: { type: "Point", coordinates } };
  }

  function toGeojsonText(features) {
    const lines = features.map((f) => JSON.stringify(f));
    return [
      "{",
      '"type": "FeatureCollection",',
      '"name": "seaRoute_cruise",',
      '"crs": { "type": "name", "properties": { "name": "urn:ogc:def:crs:OGC:1.3:CRS84" } },',
      '"features": [',
      lines.join(",\n"),
      "]",
      "}",
      "",
    ].join("\n");
  }

  /** cruises（cruiseId → details）から点と geojson 本文を作る。cruiseId の昇順 */
  function buildCruiseGeojson(cruises, coordOf) {
    const features = [];
    const unplaced = [];
    for (const cruiseId of [...cruises.keys()].sort()) {
      const d = cruises.get(cruiseId);
      const feature = cruiseFeature(cruiseId, d, coordOf);
      if (feature) features.push(feature);
      else if (d.status !== "closed") unplaced.push(`${cruiseId} ${d.businessName} ${d.cruiseName}（${d.port?.name ?? d.portId}）`);
    }
    return { text: toGeojsonText(features), features, unplaced };
  }

  /** 乗り場 ID の地域コード（先頭 4 文字）で CR + 地域コード + 連番 3 桁。既存の最大 + 1 */
  function nextCruiseId(existingIds, portId) {
    const prefix = `CR${String(portId).slice(0, 4)}`;
    let max = 0;
    for (const id of existingIds) {
      if (id.startsWith(prefix) && /^\d{3}$/.test(id.slice(prefix.length))) max = Math.max(max, Number(id.slice(prefix.length)));
    }
    return prefix + String(max + 1).padStart(3, "0");
  }

  /** 「JSON で編集」の反映前の形の検査。画面が壊れる形なら理由を返す（問題なければ ""） */
  function shapeError(d) {
    if (d.courses !== undefined && !Array.isArray(d.courses)) return "courses は配列にしてください";
    if (Array.isArray(d.courses) && d.courses.some((c) => c === null || typeof c !== "object" || Array.isArray(c))) return "courses の各要素はオブジェクトにしてください";
    if (d.wikipedia !== undefined && !Array.isArray(d.wikipedia)) return "wikipedia は配列にしてください";
    if (d.port !== undefined && (d.port === null || typeof d.port !== "object")) return "port はオブジェクトにしてください";
    return "";
  }

  function isEmpty(value) {
    return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
  }

  /** 項目を差し込んだ新しいオブジェクトを返す。既存キーの位置は動かさず、新しいキーだけ order の位置に入れる。空ならキーを消す */
  function setOrderedField(obj, key, value, order) {
    const entries = Object.entries(obj);
    const index = entries.findIndex(([k]) => k === key);
    if (isEmpty(value)) return Object.fromEntries(entries.filter(([k]) => k !== key));
    if (index >= 0) {
      entries[index] = [key, value];
      return Object.fromEntries(entries);
    }
    const rank = order.indexOf(key);
    let at = entries.length;
    if (rank >= 0) {
      const next = entries.findIndex(([k]) => order.indexOf(k) > rank);
      if (next >= 0) at = next;
    }
    entries.splice(at, 0, [key, value]);
    return Object.fromEntries(entries);
  }

  /** details の項目（KEY_ORDER の順） */
  function setCruiseField(detail, key, value) {
    return setOrderedField(detail, key, value, KEY_ORDER);
  }

  /** コース 1 件の項目（COURSE_KEYS の順） */
  function setCourseField(course, key, value) {
    return setOrderedField(course, key, value, COURSE_KEYS);
  }

  /** 見どころの textarea（1 行 1 つ）を配列にする */
  function spotsFromText(text) {
    return String(text ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }

  function daysSince(date, today) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return null;
    return Math.round((Date.parse(today) - Date.parse(date)) / 86400000);
  }

  /**
   * 周遊船タブの一覧の項目。確認日の古い順（なしが先頭）、同じなら cruiseId 順。
   * reviewed は「廃止」か「確認日が staleDays 日以内」（航路と同じ判定）
   */
  function cruiseItems({ cruises, portIds, today, staleDays = 180 }) {
    const items = [];
    for (const [cruiseId, d] of cruises) {
      const closed = d.status === "closed";
      const problems = validateCruise(cruiseId, d, portIds);
      const age = daysSince(d.lastChecked, today);
      const head = closed ? [`廃止 ${d.closedDate ?? ""}`.trim()] : d.lastChecked ? [`確認日 ${d.lastChecked}（${age} 日前）`] : [];
      items.push({
        key: `cruise:${cruiseId}`,
        type: "cruise",
        cruiseId,
        portId: d.portId,
        name: `${d.businessName ?? ""} ${d.cruiseName ?? ""}`.trim(),
        lastChecked: d.lastChecked ?? null,
        problems,
        reasons: [...head, ...problems],
        reviewed: closed || (age !== null && age <= staleDays),
        memo: typeof d.memo === "string" && d.memo.trim() !== "",
      });
    }
    items.sort((a, b) => (a.lastChecked ?? "").localeCompare(b.lastChecked ?? "") || a.cruiseId.localeCompare(b.cruiseId));
    return items;
  }

  /** 改行（CRLF / LF）の違いを無視して同じ文字列か */
  function sameText(a, b) {
    return String(a).replace(/\r\n/g, "\n") === String(b).replace(/\r\n/g, "\n");
  }

  return {
    KEY_ORDER, COURSE_KEYS, WATER, validateCruise, shapeError, cruiseFeature, toGeojsonText, buildCruiseGeojson, nextCruiseId,
    setCruiseField, setCourseField, spotsFromText, cruiseItems, sameText,
  };
});
