'use strict';
// 메인 화면과 게시판이 함께 쓰는 것
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const svg = k => `<svg viewBox="0 0 256 256" aria-hidden="true"><path d="${ICONS[k][0]}" fill="currentColor" opacity=".22"/><path d="${ICONS[k][1]}" fill="currentColor"/></svg>`;

// ---- 이 휴대폰에만 저장하는 것 ----
const store = {
  get: k => { try { return localStorage.getItem('deskbar.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('deskbar.' + k, v); return true; } catch { toast('이 휴대폰에 저장하지 못했습니다. 저장 공간이나 개인정보 보호 모드를 확인해 주세요'); return false; } },
  del: k => { try { localStorage.removeItem('deskbar.' + k); } catch { } }
};

// ---- 알림, 물어보기 ----
let toastTimer;
function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3500); }
function ask(text, ...choices) {
  const d = $('#ask');
  d.innerHTML = `<p>${esc(text)}</p>` + choices.map((c, i) => `<button class="btn ${i ? '' : 'main'}" value="${i}">${esc(c)}</button>`).join('') + '<button class="btn" value="-1">취소</button>';
  d.returnValue = '-1';
  return new Promise(done => {
    d.onclick = e => { const b = e.target.closest('button'); if (b) d.close(b.value); };
    d.onclose = () => done(Number(d.returnValue || -1));
    d.showModal();
  });
}

// ---- 아래쪽 메뉴 ----
const NAV = { meal: '식단', eat: '식당', duty: '당직', phone: '전화', work: '업무', board: '게시판', game: '게임' };
const LINK = { board: 'board.html', game: 'https://pagodulgi-web.github.io/edulife/' };   // 다른 페이지로 여는 메뉴. 게임은 웹에만 두고 새 창으로 연다
const navHtml = now => Object.entries(NAV).map(([k, n]) => `<a href="${LINK[k] || './#' + k}" ${k === 'game' ? 'target="_blank" rel="noopener" aria-label="게임, 새 창으로 열기"' : ''} data-nav="${k}" ${k === now ? 'aria-current="page"' : ''}>${svg(k)}${n}</a>`).join('');
