// ---------------- Wikipedia の行の部品（航路と周遊船で使う） ----------------
// 行は title と url の 2 欄。画面（DOM）の行が正で、変えるたびに空の行を除いた一覧を onChange に渡す。
// 「記事を追加」は画面にだけ空の行を足す（入力して change になると保存対象に入る）。0 行なら onChange([]) → 呼び出し側の setter がキーを消す。

function wikiRowHtml(w) {
  return `<li data-wiki-row>
      <input data-wiki="title" value="${esc(w?.title ?? "")}" placeholder="記事名" style="flex:1">
      <input data-wiki="url" value="${esc(w?.url ?? "")}" placeholder="https://ja.wikipedia.org/wiki/…" style="flex:2">
      <button type="button" data-wiki-act="up">↑</button>
      <button type="button" data-wiki-act="down">↓</button>
      <button type="button" data-wiki-act="rm">削除</button></li>`;
}

/** Wikipedia 欄の HTML。idPrefix は同じ画面で重ならない名前 */
function wikiFieldHtml(idPrefix, list) {
  return `<div id="${esc(idPrefix)}Wiki"><ul class="ports">${(Array.isArray(list) ? list : []).map(wikiRowHtml).join("")}</ul>
    <div class="actions"><button type="button" data-wiki-act="add">記事を追加</button></div></div>`;
}

/** wikiFieldHtml を描いたあとに呼ぶ。list は描いた時点の一覧（ほかのキーを持つ行を保つために使う） */
function bindWikiField(idPrefix, list, onChange) {
  const box = $(`${idPrefix}Wiki`);
  if (!box) return;
  const ul = box.querySelector("ul");
  const emit = () => {
    const rows = [...ul.querySelectorAll("[data-wiki-row]")].map((li) => ({
      ...(li.dataset.src !== undefined ? list[Number(li.dataset.src)] : {}),
      title: li.querySelector('[data-wiki="title"]').value,
      url: li.querySelector('[data-wiki="url"]').value,
    }));
    onChange(C.normalizeWikiList(rows));
  };
  [...ul.querySelectorAll("[data-wiki-row]")].forEach((li, i) => { li.dataset.src = String(i); });
  const bindRow = (li) => {
    li.querySelectorAll("input").forEach((el) => (el.onchange = emit));
    li.querySelector('[data-wiki-act="up"]').onclick = () => { if (li.previousElementSibling) { ul.insertBefore(li, li.previousElementSibling); emit(); } };
    li.querySelector('[data-wiki-act="down"]').onclick = () => { if (li.nextElementSibling) { ul.insertBefore(li.nextElementSibling, li); emit(); } };
    li.querySelector('[data-wiki-act="rm"]').onclick = () => { li.remove(); emit(); };
  };
  ul.querySelectorAll("[data-wiki-row]").forEach(bindRow);
  box.querySelector('[data-wiki-act="add"]').onclick = () => {
    ul.insertAdjacentHTML("beforeend", wikiRowHtml(null));
    const li = ul.lastElementChild;
    bindRow(li);
    li.querySelector("input").focus();
  };
}
