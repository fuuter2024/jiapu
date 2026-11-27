import { describe, expect, it } from 'vitest';
import { open, seal, WrongPasscode } from '../src/crypto';
import { layout } from '../src/layout';
import type { Family } from '../src/model';

const fam: Family = {
  title: '测试',
  rootGeneration: 4,
  people: [
    { id: 'a', name: '举章', gender: 'M', parentId: null, order: 0 },
    { id: 'b', name: '登阁', gender: 'M', parentId: 'a', order: 0 },
    { id: 'c', name: '登崇', gender: 'M', parentId: 'a', order: 1 },
    { id: 'd', name: '仁桦', gender: 'M', parentId: 'b', order: 0 },
    { id: 'e', name: '仁泽', gender: 'F', parentId: 'b', order: 1 },
    { id: 'f', name: '仁镜', gender: 'M', parentId: 'c', order: 0 },
  ],
};

describe('加密', () => {
  it('口令对能还原，口令错打不开，密文里看不到名字', async () => {
    const s = await seal(fam, '3322991');
    expect(JSON.stringify(s)).not.toContain('举章');
    expect(await open<Family>(s, '3322991')).toEqual(fam);
    await expect(open(s, '1234567')).rejects.toBeInstanceOf(WrongPasscode);
  });
});

describe('排版', () => {
  it('整棵树：父辈居中在子女上方，每一世一行', () => {
    const L = layout(fam);
    const at = (id: string) => L.nodes.find((n) => n.person.id === id)!;
    expect(L.nodes).toHaveLength(6);
    expect(at('b').x).toBe((at('d').x + at('e').x) / 2);
    expect(at('d').y).toBe(at('f').y);
    expect(at('d').y).toBeGreaterThan(at('b').y);
    expect([L.firstGen, L.lastGen]).toEqual([4, 6]);
  });

  it('只看一支：祖辈和旁支本人画出来，旁支后代不画', () => {
    const ids = layout(fam, 'f').nodes.map((n) => n.person.id).sort();
    expect(ids).toEqual(['a', 'b', 'c', 'f']);
  });
});
