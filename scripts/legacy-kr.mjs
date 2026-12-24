// 移行用。韓国の国内航路を、前のレイヤー名（seaRoute_KR）でも配信するための共通処理。
// サイトの切り替えから 30 日以上たったら、このファイルと呼び出し、タイルの -L seaRoute_KR を消す。
export const LEGACY_KR_LAYER = "seaRoute_KR";
export const OVERSEAS_LAYER = "seaRoute_overseas";

export function isKoreanRouteId(routeId) {
  return typeof routeId === "string" && routeId.startsWith("KR");
}

export function legacyKrFeatures(features) {
  return features.filter((feature) => isKoreanRouteId(feature.properties?.routeId));
}

/** routePages.json・portPages.json・portData.geojson に書くレイヤー名。サイトを切り替えるまでは前の名前にする */
export function publicLayerName(layer) {
  return layer === OVERSEAS_LAYER ? LEGACY_KR_LAYER : layer;
}
