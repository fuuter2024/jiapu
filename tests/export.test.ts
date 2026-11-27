import { describe, expect, it } from 'vitest';
import { exportSvg, fileName, pickScale } from '../src/export';
import type { Family } from '../src/model';

const fam: Family = {
  title: '二房（禄房）二支举章公派下',
  rootGeneration: 4,
  people: [
    { id: 'a', name: '举章', gender: 'M', parentId: null, order: 0 },
    { id: 'b', name: '登阁', gender: 'M', parentId: 'a', order: 0 },
    { id: 'c', name: '登崇', gender: 'M', parentId: 'a', order: 1 },
    { id: 'd', name: '少春', gender: 'F', parentId: 'b', order: 0 },
    { id: 'e', name: '仁镜', gender: 'M', parentId: 'c', order: 0 },
  ],
};

describe('导出图', () => {
  it('包含标题、每个名字的每个字、世代、女性黑点和图例', () => {
    const { svg } = exportSvg(fam, null);
    expect(svg).toContain('二房（禄房）二支举章公派下');
    for (const ch of '举章登阁登崇少春仁镜') expect(svg).toContain(`>${ch}</text>`);
    expect(svg).toContain('>4世<');
    expect(svg).toContain('>6世<');
    // 1 个女性 + 图例
    expect(svg.match(/<circle/g)).toHaveLength(2);
    expect(svg).toContain('#ffffff');
  });

  it('只导出一支时不画旁支的后代', () => {
    const { svg } = exportSvg(fam, 'e');
    expect(svg).toContain('>镜</text>');
    expect(svg).not.toContain('>春</text>');
  });

  it('放大倍数写进宽高，画面坐标不变', () => {
    const a = exportSvg(fam, null, 1);
    const b = exportSvg(fam, null, 3);
    expect(b.svg).toContain(`width="${a.width * 3}"`);
    expect(b.svg).toContain(`viewBox="0 0 ${a.width} ${a.height}"`);
  });

  it('名字里的特殊符号会转义', () => {
    const f = { ...fam, people: fam.people.map((p) => (p.id === 'e' ? { ...p, name: '<&' } : p)) };
    expect(exportSvg(f, null).svg).toContain('>&lt;</text>');
  });

  it('清晰度：电脑上最长边不超过 16000、手机上总像素不超过 1600 万、最多放大 4 倍', () => {
    const wide = pickScale(4800, 1500, false);
    expect(4800 * wide).toBeLessThanOrEqual(16000);
    expect(wide).toBeGreaterThanOrEqual(3);
    const phone = pickScale(4800, 1500, true);
    expect(4800 * phone * 1500 * phone).toBeLessThanOrEqual(16_000_000);
    expect(pickScale(400, 300, false)).toBe(4);
  });

  it('文件名带范围和日期', () => {
    expect(fileName('登阁·仁泽一支', 'pdf', new Date(2026, 10, 27))).toBe('家谱_登阁·仁泽一支_2026-11-27.pdf');
  });
});
