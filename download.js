'use strict';
// 모바일 자료 받기: PC판이 만든 자료 파일 1개를 관리자가 올려 두면, 입장 암호로 들어온 직원이 내려받는다.
// 파일은 Firestore의 files/staff-0, staff-1 ...에 나누어 둔다(문서 하나는 1MB까지). 공개 저장소에는 올리지 않는다.
const PART = 250000, PARTS = 10;
const KINDS = ['당직명령표', '전화번호', '업무분장표'];
let file = null, ready = false;   // file: { text, made, at, counts }

/** 자료 파일인지 확인하고, 직원 공용 자료만 남긴다(올린 사람의 식단 취향이나 식당 메모는 뺀다). */
function read(text) {
  let j; try { j = JSON.parse(text.replace(/^\ufeff/, '')); } catch { }
  const files = j && j.app === 'deskbar' && j.files ? KINDS.map(k => [k + '.csv', j.files[k + '.csv']]).filter(x => typeof x[1] === 'string' && x[1]) : [];
  if (!files.length) throw new Stop('데스크바 자료 파일이 아닙니다. PC용 데스크바에서 [올릴 파일 만들기]로 만든 파일을 골라 주세요');
  return { made: String(j.made || ''), names: files.map(([n]) => n.replace('.csv', '')), text: JSON.stringify({ app: 'deskbar', made: String(j.made || ''), files: Object.fromEntries(files) }) };
}
async function load() {
  const rows = (await db('runQuery', { structuredQuery: { from: [{ collectionId: 'files' }] } })).filter(r => r.document).map(r => r.document).sort((a, b) => a.name < b.name ? -1 : 1);
  const whole = rows.length && rows.every(r => Number(r.fields.of.integerValue) === rows.length && r.fields.at.timestampValue === rows[0].fields.at.timestampValue);
  file = whole ? { ...read(rows.map(r => r.fields.text.stringValue).join('')), at: rows[0].fields.at.timestampValue } : null;
  ready = true; render();
}
async function upload(f) {
  if (f.size > 6 << 20) throw new Stop('파일이 너무 큽니다');
  const { text, names, made } = read(await f.text());
  if (await ask(`이 파일을 올릴까요?\n\n${names.join(', ')}\n만든 때: ${made}\n\n직원 이름과 연락처가 인터넷 저장소(구글 Firebase)에 저장되고, 입장 암호를 아는 사람은 누구나 내려받을 수 있습니다. 전에 올린 파일은 바뀝니다.`, '올리기') !== 0) return;
  const parts = [];
  for (let i = 0; i < text.length;) { let e = Math.min(text.length, i + PART); if (/[\ud800-\udbff]/.test(text[e - 1])) e--; parts.push(text.slice(i, e)); i = e; }
  if (parts.length > PARTS) throw new Stop('자료가 너무 많아 올릴 수 없습니다');
  await db('commit', { writes: [...Array(PARTS).keys()].map(i => i < parts.length
    ? { update: { name: `${DB}/files/staff-${i}`, fields: { text: { stringValue: parts[i] }, of: { integerValue: parts.length } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }
    : { delete: `${DB}/files/staff-${i}` }) });
  await load(); toast('올렸습니다. 이제 직원들이 받을 수 있습니다');
}

function left() { file = null; ready = false; render(); }
const day = s => { const d = new Date(s); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
function render() {
  $('#head').innerHTML = `<span class="badge">${svg('set')}</span><div><h1>모바일 자료 받기</h1><p>파일 1개로 모든 메뉴에 적용됩니다</p></div>`;
  $('#tabs').innerHTML = navHtml('');
  const admin = session && session.role === 'admin';
  $('#main').innerHTML = !session ? enterForm('직원에게 안내된 입장 암호를 넣으면 자료 파일을 내려받을 수 있습니다. 게시판 암호와 같습니다.')
    : `<section class="card load"><h2>직원 자료 파일</h2>${!ready ? '<p class="muted">불러오는 중입니다</p>' : !file ? '<p class="muted">아직 올라온 자료가 없습니다. 관리자에게 알려 주세요.</p>' : `
        <p><b>${file.names.join(', ')}</b><br><span class="muted">${day(file.at)}에 올린 자료</span></p>
        <ol><li><b>파일 내려받기</b>를 누릅니다.</li><li><b>불러오기 화면으로</b>를 누른 뒤, <b>파일 불러오기</b>로 방금 받은 파일을 고릅니다.</li></ol>
        <button class="btn main wide" data-act="get">1. 파일 내려받기</button><a class="btn main wide" href="./#load">2. 불러오기 화면으로</a>
        <p class="muted sub">직원 이름과 연락처가 들어 있습니다. 다른 사람에게 보내지 말고, 불러온 뒤에는 내려받은 파일을 지워 주세요.</p>`}</section>
      ${admin ? `<section class="card"><b>관리자</b><p class="muted">PC용 데스크바의 [모바일로 받기] 창에서 [올릴 파일 만들기]로 만든 파일을 올립니다. 새로 올리면 전 파일과 바뀝니다.</p><div class="bar sub"><button class="btn main" data-act="pick">파일 올리기</button>${file ? '<button class="btn" data-act="erase">올린 파일 지우기</button>' : ''}</div></section>` : ''}
      <div class="bar"><span class="grow"></span><button class="btn" data-act="leave">나가기</button></div>`;
}
async function run(button, job) {
  if (button) button.disabled = true;
  try { await job(); } catch (e) { if (!(e instanceof Stop)) console.error(e); toast(e instanceof Stop ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요'); } finally { if (button) button.disabled = false; }
}
const acts = {
  get() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([file.text], { type: 'application/json' })); a.download = `데스크바_자료_${file.made.slice(0, 10).replace(/-/g, '')}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('내려받았습니다. 이제 [2. 불러오기 화면으로]를 눌러 주세요');
  },
  pick: () => $('#file').click(),
  async erase() {
    if (await ask('올린 파일을 지울까요?\n직원들이 더는 내려받을 수 없습니다. 이미 받은 휴대폰의 자료는 그대로 남습니다.', '지우기') !== 0) return;
    await db('commit', { writes: [...Array(PARTS).keys()].map(i => ({ delete: `${DB}/files/staff-${i}` })) });
    await load(); toast('지웠습니다');
  },
  leave
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) run(b, async () => acts[b.dataset.act]()); });
document.addEventListener('submit', e => { e.preventDefault(); run(e.target.querySelector('button'), async () => { await enter($('#asadmin').checked ? 'admin' : 'member', $('#pw').value); render(); await load(); }); });
$('#file').addEventListener('change', e => { const f = e.target.files[0]; if (f) run(null, async () => { try { await upload(f); } finally { e.target.value = ''; } }); });

render();
if (session) run(null, load);
