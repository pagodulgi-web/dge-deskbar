'use strict';
// PC에서 받기: PC판 "모바일로 보내기"(Transfer.cs)가 화면에 연속으로 띄우는 QR 코드를 카메라로 읽어 자료를 복원한다.
// 카메라 영상과 자료는 이 휴대폰 안에서만 처리하며 어디로도 보내지 않는다.
const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const HEAD = 9;

/** "DB:"로 시작하는 글자를 조각 하나로 푼다. 우리 것이 아니면 null */
function unpack(text) {
  if (!text.startsWith('DB:') || text.length % 3) return null;
  const b = new Uint8Array((text.length - 3) / 3 * 2);
  for (let i = 3, o = 0; i < text.length; i += 3, o += 2) {
    const [x, y, z] = [0, 1, 2].map(k => B45.indexOf(text[i + k])), v = x + y * 45 + z * 2025;
    if (x < 0 || y < 0 || z < 0 || v > 65535) return null;
    b[o] = v >> 8; b[o + 1] = v;
  }
  const p = { id: b[0] << 8 | b[1], count: b[2] << 8 | b[3], length: b[4] << 16 | b[5] << 8 | b[6], n: b[7] << 8 | b[8], data: b.slice(HEAD) };
  return p.count && Math.ceil(p.length / p.data.length) === p.count ? p : null;
}

/** 조각을 모은다. 섞여 온 조각(XOR)은 이미 가진 것으로 풀어, 서로 다른 조각이 count개가 되면 전부 복원된다. */
class Collector {
  constructor(p) { Object.assign(this, { id: p.id, count: p.count, length: p.length, size: p.data.length, got: 0, rows: new Array(p.count), seen: new Set() }); }
  same(p) { return p.id === this.id && p.count === this.count && p.length === this.length; }
  add(p) {
    if (this.seen.has(p.n)) return;
    this.seen.add(p.n);
    const bits = new Uint32Array(Math.ceil(this.count / 32)), data = p.data;
    if (p.n < this.count) bits[p.n >> 5] = 1 << (p.n & 31);
    else {
      let s = (Math.imul(p.n, 0x9E3779B1) ^ (this.id << 16 | this.count)) >>> 0 || 1;
      for (let w = 0; w < bits.length; w++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; bits[w] = s; }
      if (this.count & 31) bits[bits.length - 1] &= (1 << (this.count & 31)) - 1;
    }
    for (let i = 0; i < this.count; i++) {
      if (!(bits[i >> 5] >>> (i & 31) & 1)) continue;
      const r = this.rows[i];
      if (!r) { this.rows[i] = { bits, data }; this.got++; return; }
      mix(bits, r.bits); mix(data, r.data);
    }
  }
  get done() { return this.got === this.count; }
  join() {
    for (let i = this.count - 1; i >= 0; i--) for (let j = i + 1; j < this.count; j++) if (this.rows[i].bits[j >> 5] >>> (j & 31) & 1) mix(this.rows[i].data, this.rows[j].data);
    const all = new Uint8Array(this.count * this.size);
    this.rows.forEach((r, i) => all.set(r.data, i * this.size));
    return all.subarray(0, this.length);
  }
}
const mix = (a, b) => { for (let i = 0; i < a.length; i++) a[i] ^= b[i]; };
function crc32(b) { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; }
async function inflate(all) {
  if (!('DecompressionStream' in window)) throw Error('이 휴대폰의 인터넷 앱이 오래되어 받을 수 없습니다. 아이폰은 iOS 16.4 이상, 안드로이드는 최신 크롬이 필요합니다');
  const raw = new Uint8Array(await new Response(new Blob([all.subarray(4)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  if (crc32(raw) !== new DataView(all.buffer, all.byteOffset).getUint32(0)) throw Error('자료가 온전하지 않습니다. 처음부터 다시 받아 주세요');
  return raw;
}

const box = document.createElement('dialog');
box.id = 'receive'; box.setAttribute('aria-label', 'PC에서 받기'); document.body.append(box);
let stream, running = false, lock;
function stop() { running = false; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; if (lock) lock.release().catch(() => { }); lock = null; }
box.addEventListener('close', stop);
box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.value === 'camera') camera(); else box.close(); });

function openReceive(problem = '') {
  stop();
  box.innerHTML = `<h2>PC에서 받기</h2>${problem ? `<p class="problem">${esc(problem)}</p>` : ''}
    <ol><li>PC용 데스크바에서 <b>모바일로 보내기</b>를 누릅니다.</li><li>PC 화면 위쪽의 <b>2. 자료 보내기</b>를 누릅니다.</li><li>아래 <b>카메라 켜기</b>를 누르고 PC 화면의 QR 코드를 비춥니다.</li></ol>
    <p class="muted">당직명령표, 전화번호, 업무분장표와 내 식단·식당 기록을 한 번에 받습니다. 자료는 인터넷을 거치지 않고 이 휴대폰에만 저장됩니다.</p>
    <button class="btn main" value="camera">카메라 켜기</button><button class="btn" value="close">닫기</button>`;
  if (!box.open) box.showModal();
}

async function camera() {
  try {
    if (!navigator.mediaDevices) throw Error();
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) {
    return openReceive(e.name === 'NotAllowedError' ? '카메라 사용이 막혀 있습니다. 휴대폰 설정에서 이 인터넷 앱의 카메라를 허용한 뒤 다시 눌러 주세요.' : '카메라를 켜지 못했습니다. 카카오톡 같은 앱 안에서 열었다면 사파리나 크롬에서 열어 주세요.');
  }
  if (!box.open) return stop();
  box.innerHTML = `<h2>PC 화면의 QR 코드를 비춰 주세요</h2><div class="finder"><video playsinline muted autoplay></video></div>
    <progress max="1" value="0" aria-label="받은 양"></progress><p id="got" role="status">QR 코드를 찾고 있습니다</p>
    <p class="muted">네모 안에 꽉 차게, 흔들리지 않게 비춰 주세요. 잘 안 되면 PC 화면을 밝게 하거나 PC에서 <b>잘 안 읽히면 크게</b>를 누르세요.</p><button class="btn" value="close">그만두기</button>`;
  const video = box.querySelector('video'), bar = box.querySelector('progress'), got = box.querySelector('#got');
  video.srcObject = stream; running = true;
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => running ? lock = l : l.release(), () => { });
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true });
  let native = null, set = null;
  try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) native = new BarcodeDetector({ formats: ['qr_code'] }); } catch { }
  if (!window.QRReader) try { await script('lib/qr.js'); } catch { return openReceive('필요한 파일을 받지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
  const read = n => { try { return QRReader.decodeQR({ width: n, height: n, data: g.getImageData(0, 0, n, n).data }); } catch { return ''; } };
  const my = stream;
  while (running && stream === my) {
    await new Promise(r => video.requestVideoFrameCallback ? Promise.race([new Promise(f => video.requestVideoFrameCallback(f)), new Promise(f => setTimeout(f, 200))]).then(r) : setTimeout(r, 30));
    if (!running || !video.videoWidth) continue;
    const side = Math.min(video.videoWidth, video.videoHeight), out = Math.min(side, 1080);
    if (canvas.width !== out) canvas.width = canvas.height = out;
    g.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, out, out);
    let texts = [];
    if (native) try { texts = (await native.detect(canvas)).map(x => x.rawValue); } catch { native = null; }
    if (!texts.length) {   // 그대로 한 번, 안 되면 줄여서 한 번 더 읽는다(작은 쪽이 잡음에 강할 때가 있다)
      let t = read(out);
      if (!t && out > 720) { g.drawImage(canvas, 0, 0, out, out, 0, 0, 720, 720); t = read(720); }
      if (t) texts = [t];
    }
    for (const t of texts) {
      const p = unpack(t);
      if (!p) { if (!set && t) got.textContent = 'PC에서 [2. 자료 보내기]를 눌러 주세요'; continue; }
      if (!set || !set.same(p)) set = new Collector(p);   // PC에서 크기를 바꿨거나 창을 다시 연 경우
      set.add(p);
      bar.value = set.got / set.count; got.textContent = `받는 중 ${Math.floor(set.got / set.count * 100)}%`;
    }
    if (set && set.done) {
      stop();
      try {
        const raw = await inflate(set.join());
        box.close();
        if (navigator.vibrate) navigator.vibrate(120);
        await importFiles([new File([raw], 'PC에서 받은 자료.json')]);
      } catch (e) { openReceive(e.message); }
      return;
    }
  }
}
