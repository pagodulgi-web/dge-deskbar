'use strict';
const MAX = 200, NAME = 10, DAYS = 90, PAGE = 50;
const DB = `projects/${BOARD.project}/databases/(default)/documents`;
const API = 'https://firestore.googleapis.com/v1/';
const EMAIL = { member: 'member@deskbar.example', admin: 'admin@deskbar.example' };   // firestore.rules와 같아야 한다

let session = JSON.parse(store.get('board') || 'null');   // { role, refresh } 암호 자체는 저장하지 않는다
const mine = JSON.parse(store.get('mine') || '{}');       // 이 휴대폰에서 쓴 글: 글 이름 → 지우기 열쇠
let token = '', tokenEnd = 0, posts = [], next = null, loading = false, box = 'posts';   // box: 보고 있는 곳(posts 게시판, hidden 숨긴 글 보관함)

// ---- 서버 ----
class Stop extends Error { }   // 사용자에게 그대로 보여 줄 오류
async function call(url, options) {
  let r;
  try { r = await fetch(url, options); } catch { throw new Stop('인터넷에 연결되지 않았습니다. 잠시 뒤 다시 해 주세요'); }
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body, code: r.ok ? '' : String(((Array.isArray(body) ? body[0] : body).error || {}).message || '') };
}
const json = data => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

async function enter(role, password) {
  const r = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${BOARD.apiKey}`, json({ email: EMAIL[role], password, returnSecureToken: true }));
  if (!r.ok) throw new Stop(/TOO_MANY/.test(r.code) ? '여러 번 틀려 잠시 막혔습니다. 몇 분 뒤 다시 해 주세요' : /INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(r.code) ? '암호가 맞지 않습니다' : '들어가지 못했습니다. 관리자에게 알려 주세요');
  keep(role, r.body.refreshToken, r.body.idToken, r.body.expiresIn);
}
function keep(role, refresh, id, seconds) {
  session = { role, refresh }; token = id; tokenEnd = Date.now() + (Number(seconds) - 60) * 1000;
  store.set('board', JSON.stringify(session));
}
function leave() { session = null; token = ''; posts = []; next = null; box = 'posts'; store.del('board'); render(); }
async function pass() {
  if (token && Date.now() < tokenEnd) return token;
  const r = await call(`https://securetoken.googleapis.com/v1/token?key=${BOARD.apiKey}`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: session.refresh }) });
  if (!r.ok) {
    if (r.status >= 500 || r.status === 429) throw new Stop('서버가 응답하지 않습니다. 잠시 뒤 다시 해 주세요');
    leave(); throw new Stop('입장 암호가 바뀌었거나 기간이 지났습니다. 다시 들어와 주세요');
  }
  keep(session.role, r.body.refresh_token, r.body.id_token, r.body.expires_in);
  return token;
}
async function db(action, data) {
  const o = json(data); o.headers.Authorization = 'Bearer ' + await pass();
  const r = await call(`${API}${DB}:${action}`, o);
  if (!r.ok) throw new Stop(r.status === 429 ? '오늘 쓸 수 있는 양을 넘었습니다. 내일 다시 해 주세요' : r.status === 403 ? '권한이 없습니다. 나갔다가 다시 들어와 주세요' : '서버에서 처리하지 못했습니다. 잠시 뒤 다시 해 주세요');
  return r.body;
}
const cutoff = () => new Date(Date.now() - DAYS * 864e5).toISOString();
async function query(op, extra, from = 'posts') {
  const rows = await db('runQuery', { structuredQuery: {
    from: [{ collectionId: from }], orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }],
    ...(op ? { where: { fieldFilter: { field: { fieldPath: 'at' }, op, value: { timestampValue: cutoff() } } } } : {}), ...extra } });
  return rows.filter(r => r.document).map(({ document: d }) => ({ name: d.name, id: d.name.split('/').pop(), text: d.fields.text.stringValue, by: d.fields.name ? d.fields.name.stringValue : '', at: d.fields.at.timestampValue, del: d.fields.del.stringValue, gone: 'key' in d.fields, hid: d.fields.hid ? d.fields.hid.timestampValue : '', fields: d.fields }));
}

async function load(more) {
  if (loading || !session) return;
  loading = true;
  const from = box;
  try {
    const rows = await query(from === 'posts' ? 'GREATER_THAN_OR_EQUAL' : '', { limit: PAGE, ...(more && next ? { startAt: { values: [{ timestampValue: next }], before: true } } : {}) }, from);
    if (from !== box) return;
    next = rows.length === PAGE ? rows[rows.length - 1].at : null;
    const seen = new Set(more ? posts.map(p => p.id) : []);
    posts = [...(more ? posts : []), ...rows.filter(p => !p.gone && !seen.has(p.id))];
    list();
  } finally { loading = false; }
}

// ---- 글쓰기와 지우기 ----
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const personal = s => /(^|\D)(0\d{1,2}[-. ]?\d{3,4}[-. ]?\d{4}|\d{3,4}-\d{4}|\d{6}-?[1-8]\d{6})(?!\d)/.test(s);

async function write(text, by) {
  const id = hex(crypto.getRandomValues(new Uint8Array(10))), secret = hex(crypto.getRandomValues(new Uint8Array(16)));
  // 열쇠를 먼저 보관해야 보내는 도중에 끊겨도 지울 수 있다
  mine[id] = secret; store.set('mine', JSON.stringify(mine));
  await db('commit', { writes: [{ update: { name: `${DB}/posts/${id}`, fields: { text: { stringValue: text }, del: { stringValue: await sha(secret) }, ...(by ? { name: { stringValue: by } } : {}) } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }] });
}
async function erase(p) {
  await db('commit', { writes: [session.role === 'admin' ? { delete: p.name } : { update: { name: p.name, fields: { text: { stringValue: '' }, at: { timestampValue: p.at }, del: { stringValue: p.del }, key: { stringValue: mine[p.id] } } }, currentDocument: { exists: true } }] });
  delete mine[p.id]; store.set('mine', JSON.stringify(mine));
}
/** 숨기기와 되돌리기: 한 번에 옮기므로 중간에 끊겨도 글이 사라지거나 두 곳에 남지 않는다. */
async function move(p, to) {
  const { hid, ...fields } = p.fields;
  await db('commit', { writes: [
    { update: { name: `${DB}/${to}/${p.id}`, fields }, ...(to === 'hidden' ? { updateTransforms: [{ fieldPath: 'hid', setToServerValue: 'REQUEST_TIME' }] } : {}), currentDocument: { exists: false } },
    { delete: p.name, currentDocument: { exists: true } }] });
}
async function purge() {
  let n = 0;
  for (;;) {
    const old = await query('LESS_THAN', { limit: 300 });
    if (!old.length) return n;
    await db('commit', { writes: old.map(p => ({ delete: p.name })) }); n += old.length;
  }
}

// ---- 화면 ----
const two = n => String(n).padStart(2, '0');
function when(s) {
  const d = new Date(s), now = new Date(), time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return d.toDateString() === now.toDateString() ? `오늘 ${time}` : `${d.getMonth() + 1}월 ${d.getDate()}일 ${time}`;
}
function render() {
  $('#head').innerHTML = `<span class="badge">${svg('board')}</span><div><h1>익명 게시판(건의사항)</h1><p>짧은 글을 편하게 남겨 보세요</p></div>`;
  $('#tabs').innerHTML = navHtml('board');
  const admin = session && session.role === 'admin';
  $('#main').innerHTML = !BOARD.project || !BOARD.apiKey ? '<p class="empty">게시판을 준비하고 있습니다</p>'
    : !session ? `<form class="card load" id="enter"><h2>입장 암호를 넣어 주세요</h2><p>직원에게 안내된 암호를 아는 사람만 글을 읽고 쓸 수 있습니다. 이 휴대폰에서는 한 번만 넣으면 됩니다.</p>
        <input class="search wide" type="password" id="pw" aria-label="암호" placeholder="암호" autocomplete="current-password" required>
        <label class="check"><input type="checkbox" id="asadmin"> 관리자로 들어가기</label>
        <button class="btn main wide">들어가기</button></form>`
    : `<form class="card" id="write"><input class="search wide by" id="by" maxlength="${NAME}" placeholder="이름 (비워 두면 익명)" aria-label="이름, ${NAME}자까지. 비워 두면 익명" autocomplete="off"><textarea id="text" rows="3" maxlength="${MAX}" placeholder="하고 싶은 말을 적어 주세요" aria-label="글 내용"></textarea>
        <div class="foot"><span class="muted" id="left">0 / ${MAX}</span><button class="btn main" id="send">올리기</button></div>
        <p class="muted">이름은 글마다 마음대로 정할 수 있습니다. 다른 사람의 이름을 쓰거나 연락처, 헐뜯는 말을 적지 마세요.</p></form>
      <div class="bar"><span class="grow count" id="where">최근 ${DAYS}일 글</span><button class="btn" data-act="reload">새로고침</button><button class="btn" data-act="leave">나가기</button></div>
      ${admin ? `<div class="card"><b>관리자</b><p class="muted">모든 글을 지울 수 있습니다. ${DAYS}일이 지난 글은 화면에서만 숨겨지므로, 아래 버튼으로 서버에서도 지워 주세요. 숨긴 글은 관리자만 볼 수 있고, 직접 지울 때까지 보관됩니다.</p><div class="bar admin"><button class="btn" data-act="box" id="box">숨긴 글 보기</button><button class="btn" data-act="purge">${DAYS}일 지난 글 지우기</button></div></div>` : ''}
      <div id="list"><p class="empty">불러오는 중입니다</p></div>`;
}
function list() {
  const el = $('#list'); if (!el) return;
  const admin = session.role === 'admin', kept = box === 'hidden';
  const btn = (act, name, p) => `<button class="btn" data-act="${act}" data-v="${esc(p.id)}">${name}</button>`;
  $('#where').textContent = kept ? '숨긴 글 보관함' : `최근 ${DAYS}일 글`;
  if (admin) $('#box').textContent = kept ? '게시판으로 돌아가기' : '숨긴 글 보기';
  el.innerHTML = (posts.map(p => `<article class="card post"><b class="by">${esc(p.by || '익명')}</b><p>${esc(p.text)}</p><div class="foot"><span class="muted">${when(p.at)}${kept ? `<br>숨긴 때 ${when(p.hid)}` : mine[p.id] ? ' · 내가 쓴 글' : ''}</span><span class="btns">${kept ? btn('restore', '되돌리기', p) : admin ? btn('hide', '숨기기', p) : ''}${admin || mine[p.id] ? btn('erase', '지우기', p) : ''}</span></div></article>`).join('') || `<p class="empty">${kept ? '숨긴 글이 없습니다' : '아직 글이 없습니다. 첫 글을 남겨 보세요'}</p>`)
    + (next ? '<button class="btn more" data-act="older">이전 글 더 보기</button>' : '');
}
/** 처리하는 동안 두 번 눌리지 않게 하고, 실패하면 이유를 알린다. */
async function run(button, job) {
  if (button) button.disabled = true;
  try { await job(); } catch (e) {
    if (!(e instanceof Stop)) console.error(e);
    toast(e instanceof Stop ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요');
    const l = $('#list'); if (l && !posts.length) l.innerHTML = '<p class="empty">글을 불러오지 못했습니다</p>';
  } finally { if (button) button.disabled = false; }
}
const acts = {
  reload: () => load(),
  older: () => load(true),
  leave() { leave(); },
  async erase(v) { const p = posts.find(x => x.id === v); if (!p || await ask('이 글을 지울까요?\n지운 뒤에는 복구할 수 없습니다.', '지우기') !== 0) return; await erase(p); posts = posts.filter(x => x !== p); list(); toast('지웠습니다'); },
  async box() { box = box === 'posts' ? 'hidden' : 'posts'; posts = []; next = null; loading = false; list(); $('#list').innerHTML = '<p class="empty">불러오는 중입니다</p>'; await load(); },
  async hide(v) { const p = posts.find(x => x.id === v); if (!p || await ask('이 글을 숨길까요?\n직원에게는 보이지 않고, 관리자의 숨긴 글 보관함에 내용 그대로 남습니다.', '숨기기') !== 0) return; await move(p, 'hidden'); posts = posts.filter(x => x !== p); list(); toast('숨겨서 보관했습니다'); },
  async restore(v) { const p = posts.find(x => x.id === v); if (!p || await ask('이 글을 게시판에 다시 보이게 할까요?', '되돌리기') !== 0) return; await move(p, 'posts'); posts = posts.filter(x => x !== p); list(); toast('게시판으로 되돌렸습니다'); },
  async purge() { if (await ask(`${DAYS}일이 지난 글을 서버에서 모두 지울까요?`, '모두 지우기') !== 0) return; toast(`${await purge()}개를 지웠습니다`); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) run(b, () => acts[b.dataset.act](b.dataset.v)); });
document.addEventListener('input', e => { if (e.target.id === 'text') $('#left').textContent = `${e.target.value.length} / ${MAX}`; });
document.addEventListener('submit', e => {
  e.preventDefault();
  const button = e.target.querySelector('button');
  if (e.target.id === 'enter') run(button, async () => { await enter($('#asadmin').checked ? 'admin' : 'member', $('#pw').value); render(); await load(); });
  if (e.target.id === 'write') run(button, async () => {
    const t = $('#text'), text = t.value.trim(), by = $('#by').value.trim();
    if (!text) return toast('내용을 적어 주세요');
    if ((personal(text) || personal(by)) && await ask('전화번호나 주민등록번호처럼 보이는 숫자가 있습니다. 그래도 올릴까요?', '고치기', '그대로 올리기') !== 1) return;
    await write(text, by); t.value = ''; $('#by').value = ''; $('#left').textContent = `0 / ${MAX}`; toast('올렸습니다'); if (box !== 'posts') await acts.box(); else await load();
  });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && session) run(null, () => load()); });

render();
if (session && BOARD.project) run(null, () => load());
