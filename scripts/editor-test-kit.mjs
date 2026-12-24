// エディターのテストで使う、画面・地図の最小の代役とメモリ上のフォルダ
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const editorDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "editor");
const LAYERS = ["seaRoute", "seaRoute_limited", "seaRoute_international", "seaRoute_overseas"];
export const CRUISE_DIR = "details/seaRoute_cruise";
export const CRUISE_GEOJSON = "geojson/seaRoute_cruise.geojson";
export const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
export const named = (name, message = name) => Object.assign(new Error(message), { name });

// ---------------- フォルダの代役 ----------------
// files: パス -> { text, time }。dirs: あるフォルダのパス

export function fakeFolder(entries) {
  const fsys = { files: new Map(), dirs: new Set([""]), writes: [], clock: 1000, onWrite: null, failRead: null };
  fsys.mkdir = (p) => { const parts = p.split("/"); parts.forEach((_, i) => fsys.dirs.add(parts.slice(0, i + 1).join("/"))); };
  /** エディターの外からの書き込み */
  fsys.put = (p, text) => { fsys.mkdir(path.posix.dirname(p)); fsys.files.set(p, { text, time: ++fsys.clock }); };
  fsys.text = (p) => fsys.files.get(p)?.text;
  fsys.rmdir = (p) => {
    fsys.dirs.delete(p);
    for (const f of [...fsys.files.keys()]) if (f.startsWith(`${p}/`)) fsys.files.delete(f);
  };
  const fileHandle = (p) => ({
    kind: "file",
    async getFile() {
      if (fsys.failRead?.path === p) throw fsys.failRead.error;
      const f = fsys.files.get(p);
      if (!f) throw named("NotFoundError");
      return { lastModified: f.time, text: async () => f.text };
    },
    async createWritable() {
      let buf = "";
      return {
        async write(text) { buf += text; },
        async close() { await fsys.onWrite?.(p); fsys.writes.push(p); fsys.put(p, buf); },
      };
    },
  });
  const dirHandle = (p, name) => {
    const at = (child) => (p ? `${p}/${child}` : child);
    return {
      kind: "directory",
      name,
      async getDirectoryHandle(child, { create } = {}) {
        if (!fsys.dirs.has(at(child))) {
          if (!create) throw named("NotFoundError");
          fsys.mkdir(at(child));
        }
        return dirHandle(at(child), child);
      },
      async getFileHandle(child, { create } = {}) {
        if (!fsys.files.has(at(child))) {
          if (!create) throw named("NotFoundError");
          fsys.files.set(at(child), { text: "", time: ++fsys.clock });
        }
        return fileHandle(at(child));
      },
      async *entries() {
        for (const f of [...fsys.files.keys()]) if (path.posix.dirname(f) === p) yield [path.posix.basename(f), fileHandle(f)];
      },
      async removeEntry(child) {
        if (!fsys.files.delete(at(child))) throw named("NotFoundError");
      },
    };
  };
  for (const [p, text] of Object.entries(entries)) fsys.put(p, text);
  fsys.root = dirHandle("", "repo");
  return fsys;
}

const CRUISE = {
  businessName: "松島観光", cruiseName: "松島湾遊覧船", portId: "JP04001", water: "sea", url: "https://example.com/",
  courses: [{ name: "一周" }], lastChecked: "2026-12-01",
};

export function sampleFolder() {
  const files = {
    "ports/ports.geojson": json({ type: "FeatureCollection", features: [
      { type: "Feature", properties: { portId: "JP04001", name: "松島", source: "own" }, geometry: { type: "Point", coordinates: [141.06, 38.37] } },
    ] }),
    "ports/review-state.json": json({ reviewed: {} }),
    "ports/retired.json": json([]),
    "ports/places.json": json([]),
    "details/seaRoute/10.json": json({ businessName: "A 汽船", routeName: "甲～乙", portIds: ["JP04001"], url: "", freq: 1 }),
    "details/seaRoute/11.json": json({ businessName: "B 汽船", routeName: "丙～丁", portIds: ["JP04001"], url: "", freq: 1 }),
    [`${CRUISE_DIR}/CRJP04001.json`]: json(CRUISE),
  };
  for (const l of LAYERS) files[`geojson/${l}.geojson`] = '{\n"type": "FeatureCollection",\n"features": [\n]\n}\n';
  const folder = fakeFolder(files);
  for (const l of LAYERS) folder.mkdir(`details/${l}`);
  const { CruiseCore } = editor().sandbox;
  folder.put(CRUISE_GEOJSON, CruiseCore.buildCruiseGeojson(new Map([["CRJP04001", CRUISE]]), () => [141.06, 38.37]).text);
  return folder;
}

// ---------------- 画面の代役 ----------------

export function editor() {
  const scripts = [...fs.readFileSync(path.join(editorDir, "index.html"), "utf8").matchAll(/<script\s+src="([^":]+)"/g)].map((m) => m[1]);
  const element = (props = {}) => ({
    style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, value: "", innerHTML: "", textContent: "",
    append() {}, appendChild() {}, prepend() {}, insertAdjacentHTML() {}, contains() { return false; },
    querySelector: () => element(), querySelectorAll: () => [], ...props,
  });
  const byId = new Map([["stale", element({ value: "180" })]]);
  const get = (id) => { if (!byId.has(id)) byId.set(id, element()); return byId.get(id); };
  const body = element();
  const document = {
    body, activeElement: body, getElementById: get, createElement: () => element(), createDocumentFragment: () => element(), addEventListener() {},
  };
  const nothing = () => {};
  const map = new Proxy({}, { get: (_, k) => (k === "on" ? (type, cb) => { if (type === "load") cb(); } : k === "dragPan" ? { enable: nothing, disable: nothing } : nothing) });
  const maplibregl = { Map: function () { return map; }, NavigationControl: class {}, ScaleControl: class {}, Popup: class {}, Marker: class {}, LngLatBounds: class { extend() {} } };
  const ui = { alerts: [], confirms: [], answer: true };
  const sandbox = {
    document, maplibregl, structuredClone, addEventListener() {},
    localStorage: { getItem: () => null, setItem() {} },
    console: { ...console, error() {} },
    alert: (m) => ui.alerts.push(m),
    confirm: (m) => { ui.confirms.push(m); return ui.answer; },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const name of scripts) {
    const file = path.join(editorDir, name);
    new vm.Script(fs.readFileSync(file, "utf8"), { filename: file }).runInContext(ctx);
  }
  const run = (code) => vm.runInContext(code, ctx);
  return { sandbox, document, ui, $: get, element, run, state: run("state"), load: run("load"), save: run("save") };
}

export async function opened(folder = sampleFolder()) {
  const ed = editor();
  await ed.load(folder.root);
  assert.equal(ed.run("dirtyCount()"), 0, "読み込んだ直後は未保存なし");
  return { ed, folder };
}

/** 編集欄の入力欄を 1 つ置く。画面と同じく bindDetailForm などが onchange を付け、blur で change が起きる */
export function panelField(ed, field, value) {
  const el = ed.element({
    dataset: { field }, value, isConnected: true,
    blur() { ed.document.activeElement = ed.document.body; this.onchange?.(); },
    focus() { ed.document.activeElement = this; },
  });
  Object.assign(ed.$("panel"), {
    contains: (x) => x === el,
    querySelectorAll: (sel) => (sel === "[data-field]" ? [el] : []),
  });
  return el;
}
