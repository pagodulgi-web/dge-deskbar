'use strict';
const key = s => s.replace(/\s+/g, '');
// 2027. 1. 1. 확인하며 바뀐 상호(옛 이름 → 새 이름). 옛 이름으로 남긴 체크와 메모를 잇는다. PC판 Eatery.cs와 같아야 한다.
const RENAMED = new Map([['소풍김밥', '소풍'], ['윤봉근생돼지고기', '윤봉근생돼지고기전문점'], ['본도시락', '본도시락대구수성점'], ['울진참가자미회수성점', '울진참가자미'], ['남다른감자탕', '남다른감자탕수성점'], ['명인갈비살대구수성점', '이가네명인갈비살수성점'], ['일리아나(illiana)', '일리아나'], ['미성가(추정)', '미성가']]);
const eatKey = s => RENAMED.get(key(s)) || key(s);
const WEEK = '일월화수목금토';
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = d => add(d, -((d.getDay() + 6) % 7));
const count = (a, f) => a.reduce((n, x) => n + (f(x) ? 1 : 0), 0);

// ---- CSV(PC판과 같은 형식) ----
function parse(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  const head = rows.shift() || [], t = { head, rows: [], notes: [] };
  for (const r of rows) {
    if (r.every(x => !x)) continue;
    if (r[0] === '안내') t.notes.push(r[1] || '');
    else t.rows.push(Object.fromEntries(head.map((h, i) => [h, r[i] || ''])));
  }
  return t;
}
const quote = s => /[,"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
const csv = rows => '\ufeff' + rows.map(r => r.map(quote).join(',') + '\r\n').join('');
function decode(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('euc-kr').decode(buf); }
}

// ---- 대구광역시교육청 직제순(PC판 Org.cs와 같다) ----
const DEPTS = [['대표번호'], ['교육감실·국장실'], ['대외협력담당관', '대협', '대외'], ['감사관', '감사관실', '감사'],
  ['미래교육과', '미래'], ['유아특수교육과', '유특'], ['초등교육과', '초등'], ['중등교육과', '중등'], ['융합인재과', '융합'], ['체육예술보건과', '체보'], ['생활인성교육과', '생인'],
  ['총무과', '총무'], ['학교운영과', '학운'], ['교육복지과', '복지'], ['회계정보과', '회계'], ['교육시설과', '시설'], ['학교공간과', '미래학교추진단', '공간', '추진단'],
  ['기획조정과', '기조'], ['교육안전과', '안전총괄과', '안전'], ['행정관리과', '행관'], ['예산법무과', '예법'],
  ['교육지원과'], ['초등교육지원과'], ['중등교육지원과', '중등교육지원센터'], ['학생복지지원과'], ['행정지원과'], ['재정평생교육과'], ['시설지원과']];
const OFFICES = ['본청', '동부', '서부', '남부', '달성', '군위'];
const last = (i, n) => i < 0 ? n : i;
const dept = s => last(DEPTS.findIndex(d => d.includes(s)), DEPTS.length);
const office = s => last(OFFICES.findIndex(o => s.startsWith(o)), OFFICES.length);

// ---- 이 휴대폰에만 저장하는 것 ----
const STAFF = { duty: '당직명령표', phone: '전화번호', work: '업무분장표' };
const table = {};
function loadStaff(k) {
  const text = store.get(k); table[k] = text ? parse(text) : null;
  if (k === 'phone' && text) table.phone.rows.sort((a, b) => dept(a['부서']) - dept(b['부서']));
  if (k === 'work' && text) table.work.rows.sort((a, b) => office(a['기관']) - office(b['기관']) || dept(a['부서']) - dept(b['부서']));
}

const GOOD = '기대되는 날 기준', OUT = '나가서 먹는 날 기준';
const taste = { good: 2, out: 2, map: new Map() };   // 키 → { name, kind: 1 | -1 }
const log = { map: new Map() };                      // 키 → { name, meal, star, memo }
const names = kind => [...taste.map.values()].filter(v => v.kind === kind).map(v => v.name).sort((a, b) => a.localeCompare(b, 'ko'));
const tasteCsv = () => csv([['구분', '메뉴'], [GOOD, String(taste.good)], [OUT, String(taste.out)], ...names(1).map(n => ['선호', n]), ...names(-1).map(n => ['비선호', n])]);
const logCsv = () => csv([['상호명', '매식식당', '메모', '즐겨찾기'], ...[...log.map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(e => [e.name, e.meal ? 'O' : '', e.memo, e.star ? 'O' : ''])]);
const saveTaste = () => store.set('taste', tasteCsv());
const saveLog = () => store.set('log', logCsv());

function readTaste(t, merge) {
  const next = new Map(merge ? taste.map : []); let good = taste.good, out = taste.out, n = 0;
  for (const r of t.rows) {
    const kind = r['구분'], name = r['메뉴'];
    if (!name) continue;
    if (kind === '선호' || kind === '비선호') { next.set(key(name), { name, kind: kind === '선호' ? 1 : -1 }); n++; }
    else if (!merge && /^\d+$/.test(name)) { const v = Math.max(1, Math.min(9, +name)); if (kind === GOOD) good = v; else if (kind === OUT) out = v; }
  }
  Object.assign(taste, { map: next, good, out });
  return n;
}
function readLog(t, merge) {
  const next = new Map();
  for (const r of t.rows) if (r['상호명'] && (r['매식식당'] || r['메모'] || r['즐겨찾기'])) next.set(eatKey(r['상호명']), { name: r['상호명'], meal: !!r['매식식당'], star: !!r['즐겨찾기'], memo: r['메모'] });
  const n = next.size;
  if (merge) for (const [k, mine] of log.map) {
    const e = next.get(k);
    if (!e) { next.set(k, mine); continue; }
    e.meal = e.meal || mine.meal; e.star = e.star || mine.star;
    if (mine.memo.includes(e.memo)) e.memo = mine.memo; else if (!e.memo.includes(mine.memo)) e.memo = mine.memo + '\n' + e.memo;
  }
  log.map = next;
  return n;
}
function setLog(name, change) {
  const k = eatKey(name), e = log.map.get(k) || { name, meal: false, star: false, memo: '' };
  Object.assign(e, change);
  if (e.meal || e.star || e.memo) log.map.set(k, e); else log.map.delete(k);
  saveLog();
}

// ---- 알림, 물어보기, 파일 ----
async function share(name, text) {
  const file = new File([text], name, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(`${name} 파일을 내려받았습니다`);
}
/** 첫 줄의 제목으로 어떤 자료인지 알아낸다. */
function kindOf(t) {
  const has = (...h) => h.every(x => t.head.includes(x));
  return has('기관', '부서', '담당업무') ? 'work' : has('날짜', '책임자', '보조') ? 'duty' : has('부서', '성명', '전화번호') ? 'phone'
    : has('구분', '메뉴') ? 'taste' : has('상호명', '매식식당', '메모') ? 'log' : has('원본번호', '바른번호') ? 'fix' : has('날짜', '메뉴') || has('상호명', '주메뉴') ? 'public' : '';
}
/** PC판이 만든 자료 파일 1개(.json)를 안에 든 파일들로 푼다. 그런 파일이 아니면 그대로 돌려준다. */
async function unbundle(f) {
  if (f.size > 8 << 20) return [f];
  try {
    const text = (await f.text()).replace(/^\ufeff/, '');
    if (!text.startsWith('{"app":"deskbar"')) return [f];
    return Object.entries(JSON.parse(text).files).map(([name, t]) => new File([String(t)], name));
  } catch { return [f]; }
}
async function importFiles(files) {
  const done = [], failed = [];
  files = (await Promise.all(files.map(unbundle))).flat();
  for (const f of files) {
    let t, text, k = '';
    try { if (f.size < 8 << 20) { text = decode(await f.arrayBuffer()); t = parse(text); k = kindOf(t); } } catch { }
    if (k in STAFF) {
      if (!t.rows.length) { failed.push(f.name); continue; }
      if (!store.set(k, text)) return render();
      loadStaff(k); done.push(STAFF[k]);
    } else if (k === 'taste' || k === 'log') {
      const what = k === 'taste' ? '식단 취향' : '식당 기록', mine = k === 'taste' ? taste.map : log.map;
      const a = mine.size ? await ask(`지금 저장된 내 ${what}이 있습니다.`, '내 것에 더하기', '내 것을 지우고 똑같이 바꾸기') : 1;
      if (a < 0) continue;
      const n = (k === 'taste' ? readTaste : readLog)(t, a === 0);
      (k === 'taste' ? saveTaste : saveLog)(); done.push(`${what} ${n}${k === 'taste' ? '개' : '곳'}`);
    } else if (k === 'public') failed.push(`${f.name}(식단표와 식당 목록은 모두에게 같은 자료가 보입니다)`);
    else if (k !== 'fix') failed.push(f.name);   // 전화번호_수정.csv는 전화번호.csv에 이미 반영돼 있다
  }
  if (done.some(d => Object.values(STAFF).includes(d)) && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  render();
  if (failed.length) await ask(`${done.length ? `불러왔습니다: ${done.join(', ')}\n\n` : ''}불러오지 못했습니다: ${failed.join(', ')}\n\n[자료 파일 받기]에서 내려받은 파일인지 확인해 주세요. 다른 자료는 그대로입니다.`);
  else if (done.length) toast(`불러왔습니다: ${done.join(', ')}`);
}

// ---- 화면 ----
const TABS = {
  meal: ['식단표', '메뉴를 눌러 선호·비선호를 표시하세요', 'ill_meal'],
  eat: ['근처 식당', '즐겨찾기와 메모는 바로 저장됩니다', 'day_out'],
  duty: ['당직명령표', '날짜를 누르면 자세히 보입니다', 'ill_duty'],
  phone: ['청내 전화번호', '번호를 누르면 전화를 겁니다', 'ill_phone'],
  work: ['업무분장표', '하는 일이나 이름으로 찾아보세요', 'ill_work'],
  set: ['자료 관리', '이 휴대폰에 저장된 자료', '']
};
const view = { tab: 'meal', month: false, q: '', limit: 60, group: '', org: '본청', dept: '', day: null, week: null, dutyMonth: null, open: new Set(), tasteOpen: false };
const words = () => view.q.toLowerCase().split(/\s+/).filter(Boolean);
/** 231-0183은 10183, 232-0183은 20183처럼 내선 5자리(국번 끝자리 + 뒤 4자리)로도 찾는다. */
const ext = s => ((s || '').match(/\d-\d{4}(?!\d)/g) || []).map(n => n.replace('-', '')).join(' ');
/** 고른 기관의 행인지. '*'는 본청과 모든 지원청 */
const inOrg = r => view.org === '*' || r['기관'] === view.org;
/** 검색어를 노란색으로 표시한 안전한 HTML */
function hl(s) {
  const w = words().flatMap(x => /^\d{5}$/.test(x) ? [x, `\\d*${x[0]}-${x.slice(1)}`] : [x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')]);
  if (!w.length) return esc(s);
  return s.split(new RegExp(`(${w.join('|')})`, 'i')).map((x, i) => i % 2 ? `<mark>${esc(x)}</mark>` : esc(x)).join('');
}
const notes = t => t && t.notes.length ? `<ul class="notes">${t.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
const more = n => n > view.limit ? `<button class="btn more" data-act="more">더 보기 (${n - view.limit})</button>` : '';
const search = cue => `<input class="search" type="search" id="q" placeholder="${cue}" aria-label="${cue}" value="${esc(view.q)}" autocomplete="off" enterkeyhint="search">`;

function render() {
  document.body.dataset.tab = view.tab;
  const [title, sub, ill] = TABS[view.tab];
  $('#head').innerHTML = (ill ? `<img src="img/${ill}.png" alt="">` : '') + `<div><h1>${title}</h1><p>${sub}</p></div><button data-act="tab" data-v="set" aria-label="자료 관리">${svg('set')}</button>`;
  $('#tabs').innerHTML = navHtml(view.tab);
  $('#main').innerHTML = view.tab in STAFF && !table[view.tab] ? needFile() : pages[view.tab]();
  body();
}
/** 검색 중에는 입력 칸을 그대로 두고 결과만 다시 그린다. */
function body() { const b = $('#body'); if (b) b.innerHTML = lists[view.tab](); }

const getFile = '<div class="bar sub"><a class="btn main" href="download.html">1. 자료 파일 받기</a><button class="btn main" data-act="load">2. 파일 불러오기</button></div>';
const needFile = () => `<section class="card load"><h2>직원 자료를 불러와 주세요</h2>
  <p>직원 이름과 연락처는 입장 암호가 있어야 받을 수 있습니다. 한 번 불러오면 이 휴대폰에만 저장되고, 다음부터 바로 보입니다.</p>
  <ol><li><b>자료 파일 받기</b>를 누르고 입장 암호를 넣어 파일을 내려받습니다.</li><li>이 화면으로 돌아와 <b>파일 불러오기</b>로 그 파일을 고릅니다. 파일 1개로 당직, 전화번호, 업무분장이 모두 들어옵니다.</li></ol>
  ${getFile}</section>`;

// 식단
const dishes = r => r['메뉴'].split('/').map(x => x.trim()).filter(Boolean);
const kindOfDish = d => (taste.map.get(key(d)) || { kind: 0 }).kind;
function judge(list) {
  const like = count(list, d => kindOfDish(d) === 1), bad = count(list, d => kindOfDish(d) === -1), g = like >= taste.good, o = bad >= taste.out;
  return { like, bad, kind: list.length < 2 ? '' : g && (!o || like > bad) ? 'good' : o ? 'out' : '' };
}
/** 오늘이 든 주. 이번 주 식단이 없으면 가장 가까운 다음(없으면 마지막) 식단. */
function homeWeek() {
  const now = iso(monday(new Date())), all = table.meal.rows.map(r => r['날짜']).sort();
  return monday(date(all.find(d => d >= now) || all[all.length - 1] || now));
}
const pages = {
  meal() {
    if (!view.week) view.week = homeWeek();
    const w = view.week, mid = add(w, 2), e = add(w, 4);
    const title = view.month ? `${mid.getFullYear()}년 ${mid.getMonth() + 1}월` : `${w.getMonth() + 1}월 ${w.getDate()}일 ~ ${e.getMonth() + 1}월 ${e.getDate()}일`;
    const row = (kind, name, cls) => `<p class="sub"><b>${name} ${names(kind).length}</b></p><div class="list">${names(kind).map(n => `<button class="dish ${cls}" data-act="untaste" data-v="${esc(n)}" aria-label="${esc(n)} 삭제">${esc(n)} ✕</button>`).join('') || '<span class="muted">아직 없습니다</span>'}</div>`;
    const rule = (k, name, what) => `<div class="rule"><span>${name}: ${what} <b>${taste[k]}개</b> 이상</span><button class="btn" data-act="rule" data-v="${k}" data-n="-1" aria-label="${name} 기준 줄이기">−</button><button class="btn" data-act="rule" data-v="${k}" data-n="1" aria-label="${name} 기준 늘리기">+</button></div>`;
    return `<div class="bar"><button class="btn" data-act="move" data-n="-1" aria-label="이전">‹</button><span class="title">${title}</span><button class="btn" data-act="move" data-n="1" aria-label="다음">›</button></div>
      <div class="bar"><button class="btn" data-act="today">오늘</button><button class="btn ${view.month ? '' : 'on'}" data-act="span" data-v="">주간</button><button class="btn ${view.month ? 'on' : ''}" data-act="span" data-v="1">월간</button></div>
      <div id="body"></div>
      <details class="card" id="taste" ${view.tasteOpen ? 'open' : ''}><summary>내 취향과 공유</summary>${rule('good', '기대되는 날', '선호')}${rule('out', '나가서 먹는 날', '비선호')}${row(1, '선호 메뉴', 'like')}${row(-1, '비선호 메뉴', 'bad')}
      <div class="bar sub"><button class="btn" data-act="share" data-v="taste">공유 파일 보내기</button><button class="btn" data-act="load">불러오기</button><button class="btn" data-act="reset" data-v="taste">초기화</button></div></details>${notes(table.meal)}`;
  },
  eat() {
    const kinds = [...new Set(table.eat.rows.map(r => r['분류']))];
    return `<div class="bar">${search('상호, 메뉴, 메모로 검색')}</div>
      <div class="chips" id="chips"></div><div id="body"></div>
      <div class="bar sub"><button class="btn" data-act="share" data-v="log">공유 파일 보내기</button><button class="btn" data-act="load">불러오기</button><button class="btn" data-act="reset" data-v="log">초기화</button></div>`;
  },
  duty() {
    const m = view.dutyMonth || (view.dutyMonth = dutyHome()), all = new Set(table.duty.rows.flatMap(people).map(p => p.dept).filter(Boolean));
    return `<div class="bar"><button class="btn" data-act="dutymove" data-n="-1" aria-label="이전 달">‹</button><span class="title">${m.getFullYear()}년 ${m.getMonth() + 1}월</span><button class="btn" data-act="dutymove" data-n="1" aria-label="다음 달">›</button></div>
      <div class="bar">${search('이름·부서 검색')}<select id="dept" aria-label="부서"><option value="">부서 전체</option>${[...all].sort((a, b) => dept(a) - dept(b)).map(d => `<option ${d === view.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></div><div id="body"></div>${notes(table.duty)}`;
  },
  phone: () => `<div class="bar">${search('이름, 부서, 번호로 검색')}</div>${groupChips(table.phone.rows)}
    <p class="muted"><b class="k1">파견교사·수습전문직</b> &nbsp; <b class="k2">교육공무직</b></p><div id="body"></div>${notes(table.phone)}`,
  work() {
    const orgs = [...new Set(table.work.rows.map(r => r['기관']))];
    if (orgs.length < 2 || view.org !== '*' && !orgs.includes(view.org)) view.org = orgs[0];
    return `<div class="bar">${search('담당업무, 이름, 부서로 검색')}</div><div class="bar">${orgs.length > 1 ? `<select id="org" aria-label="기관">${orgs.map(o => `<option ${o === view.org ? 'selected' : ''}>${esc(o)}</option>`).join('')}<option value="*" ${view.org === '*' ? 'selected' : ''}>본청·지원청 전체</option></select>` : ''}<span class="chip basis" id="basis"></span></div>
      ${groupChips(table.work.rows.filter(inOrg))}<div id="body"></div>${notes(table.work)}`;
  },
  set: () => `<section class="card"><h2>직원 자료</h2>${Object.entries(STAFF).map(([k, n]) => `<div class="state"><span>${n}</span><b>${table[k] ? `${table[k].rows.length}건` : '없음'}</b></div>`).join('')}
    <p class="muted sub">불러온 자료는 이 휴대폰에만 저장되며 인터넷으로 보내지 않습니다. 휴대폰을 남에게 줄 때는 먼저 지워 주세요.</p>
    ${getFile}<div class="bar sub"><button class="btn" data-act="reset" data-v="staff">직원 자료 지우기</button></div></section>
    <section class="card"><h2>홈 화면에 추가</h2><p class="muted">아이폰은 사파리의 공유 버튼에서 "홈 화면에 추가", 안드로이드는 크롬 메뉴에서 "홈 화면에 추가"를 누르면 앱처럼 열립니다. 아이폰은 홈 화면에 추가한 앱에서 자료를 불러와야 오래 남습니다. 추가하지 않고 사파리로만 쓰면 한동안 열지 않았을 때 저장한 자료가 지워질 수 있습니다.</p></section>`
};
const groupChips = rows => `<div class="chips">${['', ...new Set(rows.map(r => r['부서']))].map(d => `<button data-act="group" data-v="${esc(d)}" class="${d === view.group ? 'on' : ''}">${esc(d || '전체')}</button>`).join('')}</div>`;
// 네이버지도 칸에 가게 고유번호나 공유 링크가 있으면 그 가게로 바로, 없으면 상호로 검색
const naverMap = (v, name) => {
  v = (v || '').trim();
  return /^\d+$/.test(v) ? `https://m.place.naver.com/place/${v}/home`
    : /^https:\/\/(naver\.me|([a-z0-9-]+\.)*naver\.com)\/[^\s"'<>]*$/i.test(v) ? v
    : 'https://map.naver.com/p/search/' + encodeURIComponent('대구 수성구 ' + name.replace(/\(.*?\)/g, '').trim());
};
const match = (r, ...extra) => { const s = (Object.values(r).join(' ') + ' ' + extra.join(' ')).toLowerCase(); return words().every(w => s.includes(w)); };

// 당직
const people = r => [['책임자', r['책임자'] || r['성명'] || ''], ['보조', r['보조']], ['비상대기', r['비상대기']]].filter(p => p[1]).map(([role, s]) => { const m = s.match(/^(.*)\((.*)\)$/); return { role, name: m ? m[1] : s, dept: m ? m[2] : '' }; });
const finding = () => !!(view.q.trim() || view.dept);
const hit = p => finding() && (!view.dept || p.dept === view.dept) && (has(p, key(view.q)) || words().length > 1 && words().every(w => has(p, w)));
// 부서는 정식 이름, 옛 이름, 약칭 어느 것으로 찾아도 된다. 한 글자는 성(정, 안…)일 수 있어 부서에서 찾지 않는다
const has = (p, w) => (p.name + `(${p.dept})`).includes(w) || w.length > 1 && !!p.dept && (DEPTS.find(d => d.includes(p.dept)) || []).some(n => n.includes(w));
function dutyHome() {
  const now = iso(new Date()), all = table.duty.rows.map(r => r['날짜']).sort(), d = date(all.find(x => x >= now) || all[all.length - 1]);
  if (!view.day) view.day = iso(d);
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
// 전화: 본청 내선 1XXXX는 밖에서 053-231-XXXX로 건다(업무분장표의 번호와 대조해 확인한 규칙).
function dial(s) {
  const n = s.split(/[~,]/)[0].trim();
  return /^1\d{4}$/.test(n) ? '053231' + n.slice(1) : /^\d{3,4}-\d{4}$/.test(n) ? '053' + n.replace('-', '') : /^0\d{1,2}-\d{3,4}-\d{4}$/.test(n) ? n.replace(/-/g, '') : '';
}
const tel = s => !s ? '' : dial(s) ? `<a class="tel" href="tel:${dial(s)}">${hl(s)}</a>` : `<button class="tel" data-act="copy" data-v="${esc(s)}">${hl(s)}</button>`;
function basis(org) {
  for (const n of table.work.notes) { const m = n.match(/^(\d{4}\. ?\d{1,2}\. ?\d{1,2}\.)자 기준(?:: (.+))?$/); if (m && (!m[2] || m[2].split(',').some(o => o.trim() === org))) return m[1]; }
  return '미상';
}

const lists = {
  set: () => '',
  meal() {
    const by = new Map(table.meal.rows.map(r => [r['날짜'], r])), today = iso(new Date());
    if (view.month) {
      const mid = add(view.week, 2), m = mid.getMonth(); let s = '<div class="grid five">' + '월화수목금'.replace(/./g, '<span>$&</span>');
      for (let w = monday(new Date(mid.getFullYear(), m, 1)); w <= new Date(mid.getFullYear(), m + 1, 0); w = add(w, 7))
        for (let i = 0; i < 5; i++) {
          const d = add(w, i), r = by.get(iso(d));
          if (d.getMonth() !== m) { s += '<span class="cell none"></span>'; continue; }
          const l = r ? dishes(r) : [], j = judge(l);
          s += `<button class="cell ${j.kind} ${iso(d) === today ? 'today' : ''}" data-act="toweek" data-v="${iso(d)}"><b>${d.getDate()}</b>${j.kind ? `<img src="img/day_${j.kind}.png" alt="${j.kind === 'good' ? '기대되는 날' : '나가서 먹는 날'}">` : esc(l.length > 1 ? l.slice(0, 2).join(' ') : l[0] || '')}</button>`;
        }
      return s + '</div>';
    }
    return [0, 1, 2, 3, 4].map(i => {
      const d = add(view.week, i), r = by.get(iso(d)), l = r ? dishes(r) : [], j = judge(l);
      return `<section class="card day ${j.kind} ${iso(d) === today ? 'today' : ''}"><h2>${d.getMonth() + 1}/${d.getDate()} (${WEEK[d.getDay()]})${iso(d) === today ? '<span class="chip">오늘</span>' : ''}${r && r['비고'] ? `<span class="chip">${esc(r['비고'])}</span>` : ''}</h2>`
        + (l.length > 1 ? `<div class="dishes">${l.map(x => { const k = kindOfDish(x); return `<button class="dish ${k === 1 ? 'like' : k ? 'bad' : ''}" data-act="dish" data-v="${esc(x)}" aria-label="${esc(x)}${k === 1 ? ', 선호' : k ? ', 비선호' : ''}">${k ? `<img src="img/day_${k === 1 ? 'like' : 'bad'}.png" alt="">` : ''}${esc(x)}</button>`; }).join('')}</div>` : `<p class="muted">${esc(l[0] || '등록된 식단이 없습니다')}</p>`)
        + (j.kind ? `<div class="verdict"><img src="img/day_${j.kind}.png" alt=""><span><b>${j.kind === 'good' ? '기대되는 날' : '나가서 먹는 날'}</b>${j.kind === 'good' ? `선호 메뉴 ${j.like}개` : `비선호 메뉴 ${j.bad}개`}</span></div>` : '') + '</section>';
    }).join('');
  },
  eat() {
    eatChips();
    const e = r => log.map.get(eatKey(r['상호명'])) || { meal: false, star: false, memo: '' };
    const rows = table.eat.rows.filter(r => (!view.group || (view.group === '즐겨찾기' ? e(r).star : view.group === '매식식당' ? e(r).meal : view.group === '메모 있음' ? e(r).memo : r['분류'] === view.group)) && match({ ...r, 비고: '', 정보확인수준: '', 네이버대조: '', 네이버지도: '' }, e(r).memo)); // 출처와 확인 기록은 보이지 않으니 찾지도 않는다
    return `<p class="count">${rows.length}곳</p>` + (rows.map(r => {
      const g = k => r[k], m = e(r), unknown = g('영업시간') === '미확인', closed = g('영업시간') === '휴업', num = dial(g('전화번호'));
      const off = g('휴무일').replace('(출처별 상이)', '').replace(/^출처별 상이\((.*)\)$/, (_, d) => d.replace('/', ' 또는 '));
      const hours = unknown || closed ? '' : `${g('영업요일')} ${g('영업시간')}${!off ? '' : off === '정보상 없음' ? ' · 휴무 정보 없음' : ' · 휴무 ' + off}${['', '-'].includes(g('브레이크타임')) ? '' : ' · 브레이크타임 ' + g('브레이크타임')}`;
      const map = naverMap(g('네이버지도'), g('상호명'));
      return `<section class="card eat ${m.meal ? 'on' : ''}"><button class="star" data-act="star" data-v="${esc(g('상호명'))}" aria-pressed="${m.star}" aria-label="${esc(g('상호명'))} 즐겨찾기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.4l-5.8 3.2 1.3-6.5L2.7 9.6l6.5-.8z"/></svg></button><h2>${hl(g('상호명'))}</h2><span class="chip">${hl(g('분류'))}</span> ${unknown ? '<span class="chip warn">영업시간 미확인</span>' : ''}${closed ? '<span class="chip warn">휴업 중</span>' : ''} <span class="muted">도보 ${esc(g('도보시간'))}분 (${esc(g('도보거리'))}m)</span>
        <p class="row">${hl(g('주메뉴'))}</p>${hours ? `<p class="row muted">${hl(hours)}</p>` : ''}<p class="muted">${g('주소') === '미확인' ? '주소 미확인' : hl(g('주소'))}</p>
        <div class="acts"><button class="btn ${m.meal ? 'on' : ''}" data-act="meal" data-v="${esc(g('상호명'))}" aria-pressed="${m.meal}">${m.meal ? '✓ ' : ''}매식식당</button>${num ? `<a class="btn" href="tel:${num}">${esc(g('전화번호'))}</a>` : ''}<a class="btn" href="${map}" target="_blank" rel="noopener noreferrer">네이버지도</a></div>
        <textarea rows="1" maxlength="1000" data-memo="${esc(g('상호명'))}" placeholder="메모를 적어 두세요" aria-label="${esc(g('상호명'))} 메모">${esc(m.memo)}</textarea></section>`;
    }).join('') || '<p class="empty">해당하는 식당이 없습니다</p>');
  },
  duty() {
    const m = view.dutyMonth, by = new Map(), today = iso(new Date());
    for (const r of table.duty.rows) { if (!by.has(r['날짜'])) by.set(r['날짜'], []); by.get(r['날짜']).push(r); }
    let s = '<div class="grid">' + WEEK.replace(/./g, '<span>$&</span>') + '<span class="cell none"></span>'.repeat(m.getDay());
    for (let d = m; d.getMonth() === m.getMonth(); d = add(d, 1)) {
      const rows = by.get(iso(d)) || [], h = rows.some(r => people(r).some(hit)), red = d.getDay() === 0 || d.getDay() !== 6 && rows.some(r => r['구분'] === '일직');
      s += `<button class="cell ${red ? 'sun' : d.getDay() === 6 ? 'sat' : ''} ${h ? 'hit' : finding() ? 'dim' : ''} ${iso(d) === view.day ? 'sel' : ''} ${iso(d) === today ? 'today' : ''}" data-act="day" data-v="${iso(d)}"><b>${d.getDate()}</b>${rows.map(r => esc(r['구분'])).join('<br>')}</button>`;
    }
    s += '</div>';
    if (finding()) {
      const found = [...by].filter(([, rows]) => rows.some(r => people(r).some(hit))).sort();
      s += `<p class="count">찾은 날 ${found.length}일</p><div class="chips">${found.map(([d]) => `<button data-act="day" data-v="${d}" class="${d === view.day ? 'on' : ''}">${+d.slice(5, 7)}/${+d.slice(8)} (${WEEK[date(d).getDay()]})</button>`).join('')}</div>`;
    }
    const d = date(view.day), rows = by.get(view.day) || [];
    return s + `<section class="card duty"><h2>${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})</h2>${rows.map(r => `<div class="sub"><span class="chip">${esc(r['구분'])}</span>${people(r).map(p => `<p><span>${p.role}</span><b>${hit(p) ? `<mark>${esc(p.name)}</mark>` : esc(p.name)}</b><span class="muted">${esc(p.dept)}</span></p>`).join('')}</div>`).join('') || '<p class="muted">등록된 당직이 없습니다</p>'}</section>`;
  },
  phone() {
    const rows = table.phone.rows.filter(r => (view.q.trim() || !view.group || r['부서'] === view.group) && match(r)); let g = '';
    return `<p class="count">${rows.length}건</p>` + rows.slice(0, view.limit).map(r => {
      const head = [r['부서'], r['담당']].filter(Boolean).join(' · '), k = r['구분'].startsWith('파견') ? 'k1' : r['구분'] ? 'k2' : '', s = head === g ? '' : `<h2 class="group">${hl(head)}</h2>`; g = head;
      return s + `<div class="card person"><div><b class="${k}">${hl(r['성명'])}</b><p class="muted">${hl(r['위치'])}</p></div>${tel(r['전화번호'])}</div>`;
    }).join('') + more(rows.length);
  },
  work() {
    const all = !!view.q.trim(), rows = table.work.rows.filter(r => inOrg(r) && (all || !view.group || r['부서'] === view.group) && match(r, ext(r['전화번호']))); let g = '';
    const dates = new Map([...new Set(table.work.rows.map(r => r['기관']))].map(o => [o, basis(o)])), every = view.org === '*', mixed = every && new Set(dates.values()).size > 1;
    $('#basis').textContent = '기준일자 ' + (mixed ? '기관별로 다름' : dates.get(every ? table.work.rows[0]['기관'] : view.org));
    return `<p class="count">${all && every ? '모든 기관에서 ' : ''}${rows.length}건</p>` + rows.slice(0, view.limit).map(r => {
      const head = [every ? r['기관'] + (mixed ? `(${dates.get(r['기관'])})` : '') : '', r['부서'], r['담당']].filter(Boolean).join(' · '), s = head === g ? '' : `<h2 class="group">${hl(head)}</h2>`; g = head;
      const id = [r['기관'], r['부서'], r['담당'], r['성명'], r['담당업무']].join('|'), open = view.open.has(id), text = r['담당업무'];
      // 접혀 있을 때도 찾은 줄이 보이게 앞으로 옮긴다
      const lines = text.split('\n'), cut = !open && all ? [...lines.filter(l => words().some(w => l.toLowerCase().includes(w))), ...lines.filter(l => !words().some(w => l.toLowerCase().includes(w)))].join('\n') : text;
      return s + `<div class="card job"><button data-act="open" data-v="${esc(id)}" aria-expanded="${open}"><b>${hl(r['성명'] || '(공석)')}</b> <span class="muted">${hl(r['직위'])}</span><div class="text ${open ? '' : 'cut'}">${hl(cut)}</div>${lines.length > 3 ? `<span class="muted">${open ? '접기' : `전체 ${lines.length}줄 보기`}</span>` : ''}</button>
        ${r['전화번호'] || r['업무대행자'] ? `<div class="tels">${r['전화번호'].split(',').map(x => tel(x.trim())).join('')}${r['업무대행자'] ? `<span class="muted">대행 ${hl(r['업무대행자'])}</span>` : ''}</div>` : ''}</div>`;
    }).join('') + more(rows.length);
  }
};
function eatChips() {
  const has = f => count(table.eat.rows, r => f(log.map.get(eatKey(r['상호명'])) || {})), kinds = [...new Set(table.eat.rows.map(r => r['분류']))], c = $('#chips'), x = c.scrollLeft;
  c.innerHTML = [['', '전체 ' + table.eat.rows.length], ['즐겨찾기', '즐겨찾기 ' + has(e => e.star)], ['매식식당', '매식식당 ' + has(e => e.meal)], ['메모 있음', '메모 있음 ' + has(e => e.memo)], ...kinds.map(k => [k, k])].map(([v, n]) => `<button data-act="group" data-v="${esc(v)}" class="${v === view.group ? 'on' : ''}">${esc(n)}</button>`).join('');
  c.scrollLeft = x;
}

// ---- 누르기와 입력 ----
const acts = {
  tab(v) { if (v === view.tab) return scrollTo(0, 0); Object.assign(view, { tab: v, q: '', group: '', dept: '', limit: 60 }); render(); scrollTo(0, 0); },
  load() { $('#file').click(); },
  more() { view.limit += 100; body(); },
  move(v, n) { view.week = view.month ? monday(new Date(add(view.week, 2).getFullYear(), add(view.week, 2).getMonth() + n, 15)) : add(view.week, 7 * n); render(); },
  today() { view.week = homeWeek(); render(); if (iso(view.week) !== iso(monday(new Date()))) toast('이번 주 식단이 없어 가장 가까운 식단을 보여 드립니다'); },
  span(v) { view.month = !!v; render(); },
  toweek(v) { view.month = false; view.week = monday(date(v)); render(); scrollTo(0, 0); },
  dish(v) { const k = kindOfDish(v), n = k === 0 ? 1 : k === 1 ? -1 : 0; if (n) taste.map.set(key(v), { name: v, kind: n }); else taste.map.delete(key(v)); saveTaste(); render(); },
  untaste(v) { taste.map.delete(key(v)); saveTaste(); render(); },
  rule(v, n) { taste[v] = Math.max(1, Math.min(9, taste[v] + n)); saveTaste(); render(); },
  share(v) { const empty = v === 'taste' ? !taste.map.size : !log.map.size; if (empty) return toast('보낼 내용이 아직 없습니다'); return v === 'taste' ? share('식단취향_공유.csv', tasteCsv()) : share('식당기록_공유.csv', logCsv()); },
  async reset(v) {
    const what = { taste: '선호·비선호 메뉴와 기준', log: '즐겨찾기, 매식식당 체크, 메모', staff: '불러온 당직명령표, 전화번호, 업무분장표' }[v];
    if (await ask(`${what}를 모두 지울까요?\n지운 뒤에는 복구할 수 없습니다.`, '모두 지우기') !== 0) return;
    if (v === 'taste') { Object.assign(taste, { good: 2, out: 2, map: new Map() }); store.del('taste'); }
    if (v === 'log') { log.map = new Map(); store.del('log'); }
    if (v === 'staff') for (const k in STAFF) { store.del(k); table[k] = null; }
    view.day = view.dutyMonth = null; render(); toast('모두 지웠습니다');
  },
  group(v, n, el) { view.group = v; view.limit = 60; if (view.tab === 'eat') return body(); el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); if (view.q) { view.q = ''; $('#q').value = ''; } body(); },
  // 골라 보는 중에 체크를 풀어도 식당이 바로 사라지지 않게 그 카드만 고친다
  meal(v, n, el) { const on = el.getAttribute('aria-pressed') !== 'true'; setLog(v, { meal: on }); el.setAttribute('aria-pressed', on); el.classList.toggle('on', on); el.textContent = (on ? '✓ ' : '') + '매식식당'; el.closest('.card').classList.toggle('on', on); eatChips(); },
  star(v, n, el) { const on = el.getAttribute('aria-pressed') !== 'true'; setLog(v, { star: on }); el.setAttribute('aria-pressed', on); eatChips(); },
  dutymove(v, n) { view.dutyMonth = new Date(view.dutyMonth.getFullYear(), view.dutyMonth.getMonth() + n, 1); render(); },
  day(v) { view.day = v; const d = date(v); const m = new Date(d.getFullYear(), d.getMonth(), 1), same = +m === +view.dutyMonth; view.dutyMonth = m; same ? body() : render(); },
  open(v) { view.open.has(v) ? view.open.delete(v) : view.open.add(v); body(); },
  copy(v) { (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast(`${v} 번호를 복사했습니다`), () => toast('복사하지 못했습니다')); }
};
document.addEventListener('click', e => {
  const n = e.target.closest('[data-nav]');
  if (n && !LINK[n.dataset.nav]) { e.preventDefault(); history.replaceState(null, '', './'); acts.tab(n.dataset.nav); }
});
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) acts[b.dataset.act](b.dataset.v, Number(b.dataset.n), b); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { view.q = t.value; view.limit = 60; body(); }
  else if (t.id === 'dept') { view.dept = t.value; body(); }
  else if (t.id === 'org') { view.org = t.value; view.group = ''; view.limit = 60; render(); }
  else if (t.dataset.memo) { setLog(t.dataset.memo, { memo: t.value.trim() }); eatChips(); }
});
document.addEventListener('toggle', e => { if (e.target.id === 'taste') view.tasteOpen = e.target.open; }, true);
$('#file').addEventListener('change', async e => { const f = [...e.target.files]; e.target.value = ''; await importFiles(f); });

// ---- 시작 ----
(async () => {
  const from = location.hash.slice(1);   // 게시판에서 메뉴를 눌러 돌아온 경우
  if (from === 'load') { view.tab = 'set'; history.replaceState(null, '', './'); }
  if (from in NAV && !LINK[from]) { view.tab = from; history.replaceState(null, '', './'); }
  for (const k in STAFF) loadStaff(k);
  const a = store.get('taste'), b = store.get('log');
  if (a) readTaste(parse(a), false);
  if (b) readLog(parse(b), false);
  try {
    [table.meal, table.eat] = await Promise.all(['식단표', '식당'].map(async n => { const r = await fetch(`data/${encodeURIComponent(n)}.csv`, { cache: 'no-cache' }); if (!r.ok) throw Error(n); return parse(decode(await r.arrayBuffer())); }));
  } catch { table.meal = table.meal || parse('날짜,메뉴,비고'); table.eat = table.eat || parse('상호명,분류'); toast('식단표와 식당 자료를 받지 못했습니다. 인터넷 연결을 확인해 주세요'); }
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
