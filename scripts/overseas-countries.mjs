// 海外の国を選んだときに地図へ映す範囲（lightweight/overseasCountries.json）を作る。
// 範囲 = 国の中心部（いちばん広い陸と、そこから 300km 以内でつながる島）+ 航路のある離れた島。
// 海外領土や遠い無人島まで入れると国が小さく映るので、航路がなければ入れない。
// 国の形は scripts/country-shape.json（OpenStreetMap の国境。島や飛び地ごとに [西, 南, 東, 北, 広さ]）。
// 形のない国は、航路のある範囲にする。
const LEADING_COUNTRIES = ["KR", "TW", "HK", "TH", "PH", "ID", "VN", "MY", "CN"];
const NEAR_KM = 300;
const KM_PER_DEGREE = 111.2;

const wrapLongitude = (lon) => ((lon + 540) % 360) - 180;
const round3 = (value) => Math.round(value * 1000) / 1000;
const gapBetween = (start1, end1, start2, end2) => Math.max(0, start2 - end1, start1 - end2);

function distanceKm(a, b) {
  const lonGap = Math.min(...[-360, 0, 360].map((shift) => gapBetween(a[0], a[2], b[0] + shift, b[2] + shift)));
  const lat = Math.max(Math.min(Math.abs(a[1]), Math.abs(a[3])), Math.min(Math.abs(b[1]), Math.abs(b[3])));
  return Math.hypot(lonGap * Math.cos((lat * Math.PI) / 180), gapBetween(a[1], a[3], b[1], b[3])) * KM_PER_DEGREE;
}

function mainPart(shape) {
  const rest = [...shape].sort((a, b) => b[4] - a[4]);
  const main = rest.splice(0, 1);
  for (let i = 0; i < main.length; i += 1) {
    for (let j = rest.length - 1; j >= 0; j -= 1) {
      if (distanceKm(main[i], rest[j]) <= NEAR_KM) {
        main.push(...rest.splice(j, 1));
      }
    }
  }
  return main;
}

// 何もない一番広いすき間の反対側を範囲にする（経度 180 度をまたぐ国で、世界全体にならないように）
function longitudeRange(boxes) {
  const merged = [];
  for (const [west, east] of boxes.map((box) => [box[0], box[2]]).sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && west <= last[1]) {
      last[1] = Math.max(last[1], east);
    } else {
      merged.push([west, east]);
    }
  }
  let range = [merged[0][0], merged.at(-1)[1]];
  let widestGap = merged[0][0] + 360 - merged.at(-1)[1];
  for (let i = 1; i < merged.length; i += 1) {
    const gap = merged[i][0] - merged[i - 1][1];
    if (gap > widestGap) {
      widestGap = gap;
      range = [merged[i][0], merged[i - 1][1] + 360];
    }
  }
  return range;
}

function routeBoxesByCountry(features) {
  const boxes = new Map();
  for (const { properties, geometry } of features) {
    const lines = geometry?.type === "LineString" ? [geometry.coordinates] : geometry?.type === "MultiLineString" ? geometry.coordinates : [];
    const points = lines.flat();
    if (!properties?.routeId || points.length === 0) {
      continue;
    }
    const country = String(properties.routeId).slice(0, 2);
    if (!boxes.has(country)) {
      boxes.set(country, []);
    }
    for (const [lon, lat] of points) {
      boxes.get(country).push([wrapLongitude(lon), lat, wrapLongitude(lon), lat]);
    }
  }
  return boxes;
}

function countryRank(country) {
  const index = LEADING_COUNTRIES.indexOf(country);
  return index < 0 ? LEADING_COUNTRIES.length : index;
}

/** 航路のある国を、一覧に出す順で返す。bbox は [西, 南, 東, 北] */
export function buildOverseasCountries(features, shapes = {}) {
  return [...routeBoxesByCountry(features)]
    .sort(([a], [b]) => countryRank(a) - countryRank(b) || (a < b ? -1 : 1))
    .map(([country, routeBoxes]) => {
      const boxes = [...(shapes[country]?.length ? mainPart(shapes[country]) : []), ...routeBoxes];
      const [west, east] = longitudeRange(boxes);
      const south = boxes.reduce((min, box) => Math.min(min, box[1]), 90);
      const north = boxes.reduce((max, box) => Math.max(max, box[3]), -90);
      return { country, bbox: [west, south, east, north].map(round3) };
    });
}
