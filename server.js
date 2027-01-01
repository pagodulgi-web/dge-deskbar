'use strict';
// 게시판(board.js)과 자료 받기(download.js)가 함께 쓰는 서버 연결. 나갔을 때 할 일은 각 화면의 left()에 적는다.
const DB = `projects/${BOARD.project}/databases/(default)/documents`;
const API = 'https://firestore.googleapis.com/v1/';
const EMAIL = { member: 'member@deskbar.example', admin: 'admin@deskbar.example' };   // firestore.rules와 같아야 한다


let session = JSON.parse(store.get('board') || 'null');   // { role, refresh } 암호 자체는 저장하지 않는다
let token = '', tokenEnd = 0;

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
function leave() { session = null; token = ''; store.del('board'); left(); }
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
const enterForm = why => `<form class="card load" id="enter"><h2>입장 암호를 넣어 주세요</h2><p>${why}</p>
        <input class="search wide" type="password" id="pw" aria-label="암호" placeholder="암호" autocomplete="current-password" required>
        <label class="check"><input type="checkbox" id="asadmin"> 관리자로 들어가기</label>
        <button class="btn main wide">들어가기</button></form>`;
