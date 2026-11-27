import './style.css';
import { open, seal, type Sealed, WrongPasscode } from './crypto';
import { clearToken, getToken, save, SaveError, setToken } from './github';
import { BOX_W, CHAR_H, ROW_H, TOP, layout } from './layout';
import * as M from './model';
import { REPO } from './config';
import { exportSvg, fileName, pickScale } from './export';

const app = document.getElementById('app')!;
const PASS_KEY = 'jiapu.passcode';
const SVG_NS = 'http://www.w3.org/2000/svg';

let family: M.Family;
let passcode = '';
let focusId: string | null = null;
let selectedId: string | null = null;
let changes: string[] = [];
const canEdit = (): boolean => !!getToken();

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
const s = (tag: string, attrs: Record<string, string | number> = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
const toast = (text: string) => {
  const t = h('div', { class: 'toast' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
};
const genName = (g: number) => `${g}世`;

/* ---------- 口令页 ---------- */

async function loadSealed(): Promise<Sealed> {
  const r = await fetch(`${import.meta.env.BASE_URL}family.enc.json`, { cache: 'no-store' });
  if (!r.ok) throw new Error('读取家谱数据失败');
  return r.json();
}

async function enter(code: string): Promise<void> {
  family = await open<M.Family>(await loadSealed(), code);
  passcode = code;
  sessionStorage.setItem(PASS_KEY, code);
  renderMain();
}

function renderGate(err = ''): void {
  const input = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', placeholder: '数字口令' });
  const btn = h('button', { class: 'primary', type: 'submit' }, '进入');
  const msg = h('div', { class: 'err' }, err);
  const form = h('form', {}, h('h1', {}, '家谱'), h('p', {}, '请输入家族口令查看'), input, btn, msg);
  form.onsubmit = async (e) => {
    e.preventDefault();
    btn.setAttribute('disabled', '');
    msg.textContent = '';
    try {
      await enter(input.value.trim());
    } catch (x) {
      msg.textContent = x instanceof WrongPasscode ? '口令不对，请再试一次' : (x as Error).message;
      btn.removeAttribute('disabled');
    }
  };
  app.replaceChildren(h('div', { class: 'gate' }, form));
  input.focus();
}

/* ---------- 主界面 ---------- */

let view = { k: 1, x: 0, y: 0 };
let svg: SVGSVGElement;
let world: SVGGElement;
let gens: SVGGElement; // 世代标签，固定在屏幕左侧，只随上下移动和缩放
let stage: HTMLDivElement;
let panelHost: HTMLDivElement;
let saveBtn: HTMLButtonElement;
let dirtyEl: HTMLSpanElement;
let hits = new Set<string>();

function renderMain(): void {
  const viewSel = h('select', { 'aria-label': '查看范围' }) as HTMLSelectElement;
  viewSel.append(h('option', { value: '' }, '全部'));
  const rootP = M.root(family);
  // 支线：始祖往下第二辈的每一位
  for (const a of M.children(family, rootP.id))
    for (const b of M.children(family, a.id)) viewSel.append(h('option', { value: b.id }, `${a.name}·${b.name}一支`));
  viewSel.value = focusId ?? '';
  viewSel.onchange = () => {
    focusId = viewSel.value || null;
    draw();
    fit();
  };

  const q = h('input', { type: 'search', placeholder: '搜名字' }) as HTMLInputElement;
  const results = h('div', { class: 'results', hidden: '' });
  q.oninput = () => {
    const found = M.search(family, q.value);
    hits = new Set(found.map((p) => p.id));
    draw();
    results.replaceChildren(
      ...(q.value.trim()
        ? found.length
          ? found.map((p) => {
              const d = h('div', {}, `${p.name}　${genName(M.generation(family, p.id))}${parentText(p)}`);
              d.onclick = () => {
                results.hidden = true;
                if (focusId && !inView(p.id)) focusId = null;
                select(p.id);
                centerOn(p.id);
              };
              return d;
            })
          : [h('div', { class: 'none' }, '没有找到')]
        : []),
    );
    results.hidden = !q.value.trim();
  };
  q.onblur = () => setTimeout(() => (results.hidden = true), 200);
  q.onfocus = () => q.value.trim() && (results.hidden = false);

  saveBtn = h('button', { class: 'primary' }, '保存') as HTMLButtonElement;
  saveBtn.onclick = doSave;
  dirtyEl = h('span', { class: 'dirty' });
  const editBtn = h('button', {}, canEdit() ? '编辑授权' : '我要编辑');
  editBtn.onclick = tokenDialog;

  const exportBtn = h('button', {}, '导出');
  exportBtn.onclick = () => exportDialog(viewSel.selectedOptions[0]?.textContent ?? '全部');

  const header = h('header', {}, h('h1', {}, family.title), viewSel, h('div', { class: 'search' }, q, results), h('div', { class: 'grow' }));
  if (canEdit()) header.append(dirtyEl, saveBtn);
  header.append(exportBtn, editBtn);

  svg = s('svg') as SVGSVGElement;
  world = s('g') as SVGGElement;
  gens = s('g', { class: 'gens' }) as SVGGElement;
  svg.append(world, gens);
  panelHost = h('div') as HTMLDivElement;
  const zoom = h('div', { class: 'zoom' });
  for (const [label, fn] of [['−', () => zoomBy(1 / 1.3)], ['⤢', fit], ['+', () => zoomBy(1.3)]] as const) {
    const b = h('button', { 'aria-label': label === '⤢' ? '全部显示' : label === '+' ? '放大' : '缩小' }, label);
    b.onclick = fn;
    zoom.append(b);
  }
  stage = h('div', { class: 'stage' }, svg, h('div', { class: 'legend' }, '● 女性'), zoom, panelHost) as HTMLDivElement;
  app.replaceChildren(h('div', { class: 'main' }, header, stage));
  bindPanZoom();
  draw();
  fit();
  updateDirty();
}

function parentText(p: M.Person): string {
  const par = p.parentId ? M.byId(family).get(p.parentId) : undefined;
  return par ? `　${par.name}之${p.gender === 'F' ? '女' : '子'}` : '　始祖';
}

function inView(id: string): boolean {
  return layout(family, focusId).nodes.some((n) => n.person.id === id);
}

function draw(): void {
  const L = layout(family, focusId);
  world.replaceChildren();
  gens.replaceChildren(s('rect', { x: 0, y: 0, width: 46, height: '100%', class: 'gens-bg' }));
  for (let g = L.firstGen; g <= L.lastGen; g++) {
    const t = s('text', { 'data-row': g - L.firstGen });
    t.textContent = genName(g);
    gens.append(t);
  }
  for (const b of L.branches) {
    const xs = b.childXs;
    const path = [`M${b.parentX},${b.parentBottom}V${b.barY}`, `M${Math.min(...xs, b.parentX)},${b.barY}H${Math.max(...xs, b.parentX)}`, ...xs.map((x) => `M${x},${b.barY}V${b.childTop}`)];
    world.append(s('path', { d: path.join(''), class: 'edge' }));
  }
  for (const n of L.nodes) {
    const cls = ['box', n.person.id === selectedId ? 'sel' : '', hits.has(n.person.id) ? 'hit' : ''].join(' ');
    const g = s('g', { class: cls, 'data-id': n.person.id });
    g.append(s('rect', { x: n.x - BOX_W / 2, y: n.y, width: BOX_W, height: n.h }));
    [...n.person.name].forEach((ch, i) => {
      const t = s('text', { x: n.x, y: n.y + 8 + CHAR_H * (i + 1) - 4, 'text-anchor': 'middle' });
      t.textContent = ch;
      g.append(t);
    });
    if (n.person.gender === 'F') g.append(s('circle', { cx: n.x - BOX_W / 2 - 6, cy: n.y - 6, r: 4, fill: '#111' }));
    g.addEventListener('click', (e) => {
      e.stopPropagation();
      select(n.person.id);
    });
    world.append(g);
  }
  world.dataset.w = String(L.width);
  world.dataset.h = String(L.height);
  applyView();
}

/* ---------- 拖动与缩放 ---------- */

function applyView(): void {
  world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
  for (const t of gens.querySelectorAll('text')) {
    const row = Number(t.getAttribute('data-row'));
    t.setAttribute('x', '6');
    t.setAttribute('y', String(view.y + (TOP + row * ROW_H + 40) * view.k));
  }
}

function fit(): void {
  const r = stage.getBoundingClientRect();
  const w = Number(world.dataset.w), hh = Number(world.dataset.h);
  const whole = Math.min(r.width / w, r.height / hh, 1.5);
  // 手机竖屏整棵树缩到一屏会小得看不清：至少放大到 0.55，从顶部开始，横向对准始祖
  const k = r.width < 640 ? Math.max(whole, 0.55) : whole;
  if (k > whole) {
    const top = layout(family, focusId).nodes.find((n) => n.person.parentId === null)!;
    view = { k, x: r.width / 2 - top.x * k, y: 8 };
  } else view = { k, x: (r.width - w * k) / 2, y: Math.max(0, (r.height - hh * k) / 2) };
  applyView();
}

function zoomBy(f: number, cx?: number, cy?: number): void {
  const r = stage.getBoundingClientRect();
  const px = cx ?? r.width / 2, py = cy ?? r.height / 2;
  const k = Math.min(4, Math.max(0.1, view.k * f));
  view = { k, x: px - ((px - view.x) * k) / view.k, y: py - ((py - view.y) * k) / view.k };
  applyView();
}

function centerOn(id: string): void {
  const n = layout(family, focusId).nodes.find((x) => x.person.id === id);
  if (!n) return;
  const r = stage.getBoundingClientRect();
  view.k = Math.max(view.k, 0.9);
  view.x = r.width / 2 - n.x * view.k;
  view.y = r.height / 3 - n.y * view.k;
  applyView();
}

function bindPanZoom(): void {
  const pts = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let start = { x: 0, y: 0 };
  let moved = false; // 移动超过几像素才算拖动，否则当作点选
  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('.panel, .zoom')) {
      moved = false;
      return;
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      start = { x: e.clientX, y: e.clientY };
      moved = false;
    }
  });
  stage.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) {
      moved = true;
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('dragging');
    }
    if (pts.size === 1 && moved) {
      view.x += e.clientX - p.x;
      view.y += e.clientY - p.y;
      applyView();
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = stage.getBoundingClientRect();
      if (pinch) zoomBy(d / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch = d;
    }
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
    if (!pts.size) stage.classList.remove('dragging');
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  svg.addEventListener('click', () => !moved && select(null));
  stage.addEventListener('click', (e) => moved && e.stopPropagation(), true);
  window.addEventListener('resize', () => applyView());
}

/* ---------- 人物面板 ---------- */

function select(id: string | null): void {
  selectedId = id;
  draw();
  renderPanel();
}

function change(next: M.Family, note: string): void {
  family = next;
  changes.push(note);
  updateDirty();
  draw();
  renderPanel();
}

function updateDirty(): void {
  if (!saveBtn) return;
  saveBtn.disabled = changes.length === 0;
  dirtyEl.textContent = changes.length ? `有 ${changes.length} 处修改未保存` : '';
}

function renderPanel(): void {
  panelHost.replaceChildren();
  if (!selectedId) return;
  const p = M.byId(family).get(selectedId);
  if (!p) return;
  const gen = M.generation(family, p.id);
  const kids = M.children(family, p.id);
  const close = h('button', { class: 'close', 'aria-label': '关闭' }, '×');
  close.onclick = () => select(null);
  const panel = h('div', { class: 'panel' }, close, h('h2', {}, p.name), h('div', { class: 'meta' }, `${genName(gen)}${parentText(p)}${kids.length ? `，子女 ${kids.length} 人` : ''}`));
  panelHost.append(panel);
  if (!canEdit()) return;

  const msg = h('div', { class: 'msg' });
  const guard = (fn: () => void) => () => {
    msg.textContent = '';
    try {
      fn();
    } catch (x) {
      msg.textContent = (x as Error).message;
    }
  };

  const name = h('input', { value: p.name }) as HTMLInputElement;
  const commitName = guard(() => {
    // 回车和失去焦点都会触发，和当前名字比较，避免同一次改名记两遍
    const now = M.byId(family).get(p.id)?.name;
    if (now !== undefined && name.value.trim() !== now) change(M.rename(family, p.id, name.value), `${now} 改名为 ${name.value.trim()}`);
  });
  name.onchange = commitName;
  name.onkeydown = (e) => e.key === 'Enter' && commitName();

  const seg = h('div', { class: 'row seg' });
  for (const [g, label] of [['M', '男'], ['F', '女']] as const) {
    const b = h('button', { class: p.gender === g ? 'on' : '' }, label);
    b.onclick = guard(() => p.gender !== g && change(M.setGender(family, p.id, g), `${p.name} 性别改为${label}`));
    seg.append(b);
  }

  const order = h('div', { class: 'row' });
  const left = h('button', {}, '◀ 左移');
  const right = h('button', {}, '右移 ▶');
  left.onclick = guard(() => change(M.move(family, p.id, -1), `${p.name} 排行前移`));
  right.onclick = guard(() => change(M.move(family, p.id, 1), `${p.name} 排行后移`));
  if (!p.parentId) [left, right].forEach((b) => b.setAttribute('disabled', ''));
  order.append(left, right);

  const parentSel = h('select') as HTMLSelectElement;
  if (p.parentId) {
    const own = M.descendants(family, p.id);
    const options = family.people
      .filter((x) => !own.has(x.id))
      .map((x) => ({ x, g: M.generation(family, x.id) }))
      .sort((a, b) => a.g - b.g || a.x.name.localeCompare(b.x.name, 'zh'));
    for (const { x, g } of options) parentSel.append(h('option', { value: x.id }, `${genName(g)} ${x.name}${parentText(x)}`));
    parentSel.value = p.parentId;
    parentSel.onchange = guard(() => {
      const np = M.byId(family).get(parentSel.value)!;
      change(M.reparent(family, p.id, np.id), `${p.name} 改为 ${np.name} 的子女`);
    });
  } else parentSel.disabled = true;

  // 添加
  const newName = h('input', { placeholder: '新成员名字' }) as HTMLInputElement;
  let newGender: M.Gender = 'M';
  const ng = h('div', { class: 'row seg' });
  const ngBtns = (['M', 'F'] as const).map((g) => {
    const b = h('button', { class: g === newGender ? 'on' : '' }, g === 'M' ? '男' : '女');
    b.onclick = () => {
      newGender = g;
      ngBtns.forEach((x, i) => x.classList.toggle('on', ['M', 'F'][i] === g));
    };
    return b;
  });
  ng.append(...ngBtns);
  const addKid = h('button', {}, '添为子女');
  const addSib = h('button', {}, '添为兄弟姐妹');
  addKid.onclick = guard(() => {
    const r = M.addChild(family, p.id, newName.value, newGender);
    change(r.family, `${p.name} 名下新增 ${newName.value.trim()}`);
    select(r.id);
  });
  addSib.onclick = guard(() => {
    const r = M.addSibling(family, p.id, newName.value, newGender);
    change(r.family, `新增 ${newName.value.trim()}（${p.name} 的兄弟姐妹）`);
    select(r.id);
  });
  if (!p.parentId) addSib.setAttribute('disabled', '');

  const del = h('button', { class: 'danger' }, '删除此人');
  del.onclick = guard(() => {
    const n = M.descendants(family, p.id).size - 1;
    if (!confirm(n ? `删除 ${p.name} 及其 ${n} 位后代？` : `删除 ${p.name}？`)) return;
    const next = M.remove(family, p.id);
    selectedId = null;
    change(next, n ? `删除 ${p.name} 及其 ${n} 位后代` : `删除 ${p.name}`);
  });
  if (!p.parentId) del.setAttribute('disabled', '');

  panel.append(
    h('label', {}, '名字'), name,
    h('label', {}, '性别'), seg,
    h('label', {}, '在兄弟姐妹中的排行'), order,
    h('label', {}, '父辈'), parentSel,
    h('div', { class: 'add' }, h('label', {}, '添加新成员'), newName, ng, h('div', { class: 'row', style: 'margin-top:6px' }, addKid, addSib)),
    h('div', { class: 'row', style: 'margin-top:12px' }, del),
    msg,
  );
}

/* ---------- 保存与授权 ---------- */

async function doSave(): Promise<void> {
  const errs = M.validate(family);
  if (errs.length) return toast(`数据有问题，没有保存：${errs[0]}`);
  const token = getToken();
  if (!token) return tokenDialog();
  saveBtn.disabled = true;
  saveBtn.textContent = '保存中…';
  try {
    const text = JSON.stringify(await seal(family, passcode)) + '\n';
    const summary = changes.length <= 5 ? changes.join('；') : `${changes.slice(0, 5).join('；')} 等 ${changes.length} 处`;
    await save(text, `家谱：${summary}`, token);
    changes = [];
    toast('已保存。家人看到新版本大约需要 1～2 分钟');
  } catch (x) {
    toast(x instanceof SaveError ? x.message : `保存失败：${(x as Error).message}`);
  } finally {
    saveBtn.textContent = '保存';
    updateDirty();
  }
}

/* ---------- 导出 JPG / PDF ---------- */

const isMobileSafari = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const DPI = 300;
const mm = (px: number) => (px / DPI) * 25.4;

function download(blob: Blob, name: string): void {
  const a = h('a', { href: URL.createObjectURL(blob), download: name }) as HTMLAnchorElement;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** 按清晰度放大后的世系图画到画布上（矢量重新绘制，不是把小图拉大） */
async function renderCanvas(): Promise<HTMLCanvasElement> {
  const base = exportSvg(family, focusId);
  const scale = pickScale(base.width, base.height, isMobileSafari());
  const { svg } = exportSvg(family, focusId, scale);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = Math.round(base.width * scale);
  c.height = Math.round(base.height * scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

async function doExport(kind: 'jpg' | 'pdf', label: string): Promise<string> {
  const c = await renderCanvas();
  if (kind === 'jpg') {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error('图片太大，这台设备生成不了，请换电脑导出');
    download(blob, fileName(label, 'jpg'));
    return `已导出 JPG：${c.width}×${c.height} 像素`;
  }
  const { jsPDF } = await import('jspdf');
  const w = mm(c.width), hh = mm(c.height);
  const doc = new jsPDF({ orientation: w >= hh ? 'landscape' : 'portrait', unit: 'mm', format: [w, hh], compress: true });
  doc.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, hh, undefined, 'FAST');
  download(doc.output('blob'), fileName(label, 'pdf'));
  return `已导出 PDF：${Math.round(w)}×${Math.round(hh)} 毫米，${DPI} DPI`;
}

function exportDialog(label: string): void {
  const msg = h('p', { class: 'muted' }, '导出你现在看的范围。要导出别的支，先在左上角切换。');
  const jpg = h('button', { class: 'primary' }, 'JPG 高清图片');
  const pdf = h('button', { class: 'primary' }, 'PDF 可打印');
  const cancel = h('button', {}, '关闭');
  const d = h('dialog', {}, h('h2', {}, `导出：${label}`), msg, h('div', { class: 'row' }, cancel, jpg, pdf));
  const run = (kind: 'jpg' | 'pdf') => async () => {
    [jpg, pdf].forEach((b) => b.setAttribute('disabled', ''));
    msg.textContent = '正在生成，图比较大，请稍等几秒…';
    try {
      msg.textContent = await doExport(kind, label);
    } catch (x) {
      msg.textContent = `导出失败：${(x as Error).message}`;
    } finally {
      [jpg, pdf].forEach((b) => b.removeAttribute('disabled'));
    }
  };
  jpg.onclick = run('jpg');
  pdf.onclick = run('pdf');
  cancel.onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

function tokenDialog(): void {
  const input = h('input', { type: 'password', placeholder: '粘贴 GitHub 授权码', autocomplete: 'off' }) as HTMLInputElement;
  const repoUrl = `https://github.com/${REPO.owner}/${REPO.name}`;
  const d = h(
    'dialog',
    {},
    h('h2', {}, '在这台设备上开启编辑'),
    h('p', {}, '只有家谱仓库的主人能保存修改。第一次在新设备上编辑时，需要一个只针对家谱仓库的 GitHub 授权码：'),
    h(
      'ol',
      {},
      h('li', {}, '打开 ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'GitHub 新建授权码'), ' 页面'),
      h('li', {}, '“仓库范围”只选 ', h('a', { href: repoUrl, target: '_blank', rel: 'noopener' }, REPO.name)),
      h('li', {}, '“权限”里把“Contents（内容）”设为“读写”'),
      h('li', {}, '生成后复制，粘贴到下面'),
    ),
    input,
  );
  const ok = h('button', { class: 'primary' }, '保存授权码');
  const cancel = h('button', {}, '取消');
  const row = h('div', { class: 'row' });
  if (canEdit()) {
    const off = h('button', { class: 'danger' }, '在这台设备上关闭编辑');
    off.onclick = () => {
      clearToken();
      d.close();
      renderMain();
    };
    row.append(off);
  }
  row.append(cancel, ok);
  d.append(row);
  ok.onclick = () => {
    if (!input.value.trim()) return;
    setToken(input.value);
    d.close();
    renderMain();
    toast('这台设备已可以编辑');
  };
  cancel.onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

window.addEventListener('beforeunload', (e) => {
  if (changes.length) e.preventDefault();
});

/* ---------- 启动 ---------- */

const remembered = sessionStorage.getItem(PASS_KEY);
if (remembered) enter(remembered).catch(() => renderGate());
else renderGate();
