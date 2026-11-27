import { describe, expect, it } from 'vitest';
import * as M from '../src/model';

const fam = (): M.Family => ({
  title: '测试',
  rootGeneration: 4,
  people: [
    { id: 'a', name: '举章', gender: 'M', parentId: null, order: 0 },
    { id: 'b', name: '登阁', gender: 'M', parentId: 'a', order: 0 },
    { id: 'c', name: '登崇', gender: 'M', parentId: 'a', order: 1 },
    { id: 'd', name: '仁桦', gender: 'M', parentId: 'b', order: 0 },
    { id: 'e', name: '敬汾', gender: 'M', parentId: 'd', order: 0 },
  ],
});

describe('家谱编辑', () => {
  it('改名去掉首尾空格，空名字不允许', () => {
    expect(M.byId(M.rename(fam(), 'd', ' 仁樺 ')).get('d')!.name).toBe('仁樺');
    expect(() => M.rename(fam(), 'd', '  ')).toThrow('名字不能为空');
  });

  it('改性别', () => {
    expect(M.byId(M.setGender(fam(), 'e', 'F')).get('e')!.gender).toBe('F');
  });

  it('世代从始祖往下数', () => {
    expect(M.generation(fam(), 'a')).toBe(4);
    expect(M.generation(fam(), 'e')).toBe(7);
  });

  it('添加子女排在最后，添加兄弟姐妹紧挨在右边', () => {
    const r1 = M.addChild(fam(), 'a', '新一', 'F');
    expect(M.children(r1.family, 'a').map((p) => p.name)).toEqual(['登阁', '登崇', '新一']);
    const r2 = M.addSibling(fam(), 'b', '新二', 'M');
    expect(M.children(r2.family, 'a').map((p) => p.name)).toEqual(['登阁', '新二', '登崇']);
    expect(M.validate(r2.family)).toEqual([]);
  });

  it('新编号不和已有的重复', () => {
    const r = M.addChild(fam(), 'e', 'x', 'M');
    const r2 = M.addChild(r.family, 'e', 'y', 'M');
    expect(new Set(r2.family.people.map((p) => p.id)).size).toBe(r2.family.people.length);
  });

  it('删除连同后代一起删，兄弟排行重新编号；始祖不能删', () => {
    const f = M.remove(fam(), 'b');
    expect(f.people.map((p) => p.name)).toEqual(['举章', '登崇']);
    expect(M.byId(f).get('c')!.order).toBe(0);
    expect(() => M.remove(fam(), 'a')).toThrow('始祖不能删除');
  });

  it('左移右移交换排行，到头不动', () => {
    const f = M.move(fam(), 'c', -1);
    expect(M.children(f, 'a').map((p) => p.name)).toEqual(['登崇', '登阁']);
    expect(M.move(f, 'c', -1)).toBe(f);
  });

  it('改挂父辈连同后代一起移动，不能挂到自己的后代下', () => {
    const f = M.reparent(fam(), 'd', 'c');
    expect(M.children(f, 'c').map((p) => p.name)).toEqual(['仁桦']);
    expect(M.generation(f, 'e')).toBe(7);
    expect(() => M.reparent(fam(), 'b', 'e')).toThrow('不能挂到自己或自己的后代下面');
  });

  it('检查能发现多个始祖、父辈不存在和循环', () => {
    const f = fam();
    f.people.push({ id: 'z', name: '孤', gender: 'M', parentId: null, order: 0 });
    expect(M.validate(f).join()).toContain('始祖');
    const g = fam();
    g.people[1] = { ...g.people[1], parentId: 'e' };
    expect(M.validate(g).join()).toContain('循环');
    const k = fam();
    k.people[4] = { ...k.people[4], parentId: 'nope' };
    expect(M.validate(k).join()).toContain('父辈不存在');
  });

  it('按名字搜索', () => {
    expect(M.search(fam(), '登').map((p) => p.id)).toEqual(['b', 'c']);
    expect(M.search(fam(), ' ')).toEqual([]);
  });
});
