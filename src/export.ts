// 导出用的世系图：白底、标题、左侧世代、右上角女性图例，画法同网页（同原始世系图）。
// 只生成独立的 SVG 文本；转成 JPG / PDF 在 main.ts 里做。

import { BOX_W, CHAR_H, ROW_H, TOP, layout } from './layout';
import type { Family } from './model';

export const FONT = "'PingFang SC','Microsoft YaHei','Noto Sans SC','Source Han Sans SC','Hiragino Sans GB',sans-serif";
const HEAD = 120; // 标题区高度
const PAD = 40;

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface ExportImage {
  svg: string;
  /** 原始尺寸（导出时再按倍数放大） */
  width: number;
  height: number;
}

/** scale：输出图片相对原始尺寸的放大倍数，写进 svg 的宽高，保证按大尺寸重新绘制而不是放大位图 */
export function exportSvg(f: Family, focusId: string | null, scale = 1): ExportImage {
  const L = layout(f, focusId);
  const width = Math.max(Math.round(L.width + PAD), 900);
  const height = Math.round(L.height + HEAD - TOP + PAD);
  const dy = HEAD - TOP;
  const parts: string[] = [];
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`);
  parts.push(`<text x="${width / 2}" y="72" text-anchor="middle" font-size="34" font-weight="600" fill="#111">${esc(f.title)}</text>`);
  parts.push(`<circle cx="${width - 120}" cy="${57}" r="7" fill="#111"/><text x="${width - 106}" y="64" font-size="20" fill="#111">女性</text>`);
  for (let g = L.firstGen; g <= L.lastGen; g++)
    parts.push(`<text x="24" y="${dy + TOP + (g - L.firstGen) * ROW_H + 52}" font-size="22" fill="#111">${g}世</text>`);
  const lines: string[] = [];
  for (const b of L.branches) {
    const xs = b.childXs;
    lines.push(`M${b.parentX},${b.parentBottom + dy}V${b.barY + dy}`, `M${Math.min(...xs, b.parentX)},${b.barY + dy}H${Math.max(...xs, b.parentX)}`, ...xs.map((x) => `M${x},${b.barY + dy}V${b.childTop + dy}`));
  }
  parts.push(`<path d="${lines.join('')}" fill="none" stroke="#333" stroke-width="1.2"/>`);
  for (const n of L.nodes) {
    const y = n.y + dy;
    parts.push(`<rect x="${n.x - BOX_W / 2}" y="${y}" width="${BOX_W}" height="${n.h}" fill="#fff" stroke="#333" stroke-width="1.2"/>`);
    [...n.person.name].forEach((ch, i) => parts.push(`<text x="${n.x}" y="${y + 8 + CHAR_H * (i + 1) - 4}" text-anchor="middle" font-size="18" fill="#111">${esc(ch)}</text>`));
    if (n.person.gender === 'F') parts.push(`<circle cx="${n.x - BOX_W / 2 - 6}" cy="${y - 6}" r="4" fill="#111"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * scale)}" height="${Math.round(height * scale)}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">${parts.join('')}</svg>`;
  return { svg, width, height };
}

/**
 * 选放大倍数：越大越清楚，但浏览器画布有上限。
 * 电脑上最长边不超过 16000 像素、总像素不超过 1.2 亿；苹果手机上总像素不超过 1600 万。
 */
export function pickScale(width: number, height: number, mobileSafari: boolean): number {
  const maxEdge = mobileSafari ? 8000 : 16000;
  const maxArea = mobileSafari ? 16_000_000 : 120_000_000;
  const s = Math.min(4, maxEdge / Math.max(width, height), Math.sqrt(maxArea / (width * height)));
  return Math.max(1, Math.floor(s * 100) / 100);
}

/** 文件名：家谱_全部_2026-11-27 / 家谱_登阁·仁泽一支_2026-11-27 */
export function fileName(viewLabel: string, ext: 'jpg' | 'pdf', now = new Date()): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `家谱_${viewLabel}_${d}.${ext}`;
}
