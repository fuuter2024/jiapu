// 家谱数据与编辑操作。所有操作都返回新的数据，不改动传入的对象。

export type Gender = 'M' | 'F';

export interface Person {
  id: string;
  name: string;
  gender: Gender;
  /** 父（或母）亲的 id；始祖为 null */
  parentId: string | null;
  /** 在兄弟姐妹中的排行，从小到大 = 从左到右 */
  order: number;
}

export interface Family {
  title: string;
  /** 始祖是第几世 */
  rootGeneration: number;
  people: Person[];
}

export function byId(f: Family): Map<string, Person> {
  return new Map(f.people.map((p) => [p.id, p]));
}

export function root(f: Family): Person {
  const roots = f.people.filter((p) => p.parentId === null);
  if (roots.length !== 1) throw new Error(`应当只有一位始祖，现在有 ${roots.length} 位`);
  return roots[0];
}

export function children(f: Family, id: string): Person[] {
  return f.people.filter((p) => p.parentId === id).sort((a, b) => a.order - b.order);
}

export function generation(f: Family, id: string): number {
  const m = byId(f);
  let g = f.rootGeneration;
  let p = m.get(id);
  while (p && p.parentId) {
    p = m.get(p.parentId);
    g++;
  }
  return g;
}

/** 本人及全部后代的 id */
export function descendants(f: Family, id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of f.people) {
      if (p.parentId && out.has(p.parentId) && !out.has(p.id)) {
        out.add(p.id);
        grew = true;
      }
    }
  }
  return out;
}

/** 数据有问题时返回中文说明，没问题返回空数组 */
export function validate(f: Family): string[] {
  const errs: string[] = [];
  const m = byId(f);
  if (m.size !== f.people.length) errs.push('有重复的编号');
  const roots = f.people.filter((p) => p.parentId === null);
  if (roots.length !== 1) errs.push(`应当只有一位始祖，现在有 ${roots.length} 位`);
  for (const p of f.people) {
    if (!p.name.trim()) errs.push(`有人的名字是空的（编号 ${p.id}）`);
    if (p.gender !== 'M' && p.gender !== 'F') errs.push(`${p.name} 的性别不对`);
    if (p.parentId && !m.has(p.parentId)) errs.push(`${p.name} 的父辈不存在`);
    // 往上走不能回到自己
    const seen = new Set<string>();
    let cur: Person | undefined = p;
    while (cur && cur.parentId) {
      if (seen.has(cur.id)) {
        errs.push(`${p.name} 的上下辈关系出现了循环`);
        break;
      }
      seen.add(cur.id);
      cur = m.get(cur.parentId);
    }
  }
  return errs;
}

function update(f: Family, id: string, patch: Partial<Person>): Family {
  if (!f.people.some((p) => p.id === id)) throw new Error('找不到这个人');
  return { ...f, people: f.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

export function rename(f: Family, id: string, name: string): Family {
  const n = name.trim();
  if (!n) throw new Error('名字不能为空');
  return update(f, id, { name: n });
}

export function setGender(f: Family, id: string, gender: Gender): Family {
  return update(f, id, { gender });
}

export function newId(f: Family): string {
  const used = new Set(f.people.map((p) => p.id));
  for (let i = f.people.length + 1; ; i++) {
    const id = `p${i}`;
    if (!used.has(id)) return id;
  }
}

/** 给 parentId 添一个子女，排在 afterId 之后（不给就排最后） */
export function addChild(f: Family, parentId: string, name: string, gender: Gender, afterId?: string): { family: Family; id: string } {
  if (!byId(f).has(parentId)) throw new Error('找不到父辈');
  const n = name.trim();
  if (!n) throw new Error('名字不能为空');
  const sibs = children(f, parentId);
  const at = afterId ? sibs.findIndex((s) => s.id === afterId) + 1 : sibs.length;
  const id = newId(f);
  const ordered = [...sibs.slice(0, at).map((s) => s.id), id, ...sibs.slice(at).map((s) => s.id)];
  const people = f.people.map((p) => (p.parentId === parentId ? { ...p, order: ordered.indexOf(p.id) } : p));
  people.push({ id, name: n, gender, parentId, order: ordered.indexOf(id) });
  return { family: { ...f, people }, id };
}

/** 在某人右边添一个兄弟姐妹 */
export function addSibling(f: Family, id: string, name: string, gender: Gender): { family: Family; id: string } {
  const p = byId(f).get(id);
  if (!p) throw new Error('找不到这个人');
  if (!p.parentId) throw new Error('始祖不能添加兄弟姐妹');
  return addChild(f, p.parentId, name, gender, id);
}

/** 删除本人及全部后代 */
export function remove(f: Family, id: string): Family {
  const p = byId(f).get(id);
  if (!p) throw new Error('找不到这个人');
  if (!p.parentId) throw new Error('始祖不能删除');
  const gone = descendants(f, id);
  return renumber({ ...f, people: f.people.filter((x) => !gone.has(x.id)) }, p.parentId);
}

/** 在兄弟姐妹中左移（-1）或右移（+1） */
export function move(f: Family, id: string, dir: -1 | 1): Family {
  const p = byId(f).get(id);
  if (!p || !p.parentId) return f;
  const sibs = children(f, p.parentId).map((s) => s.id);
  const i = sibs.indexOf(id);
  const j = i + dir;
  if (j < 0 || j >= sibs.length) return f;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  return { ...f, people: f.people.map((x) => (x.parentId === p.parentId ? { ...x, order: sibs.indexOf(x.id) } : x)) };
}

/** 改挂到另一位父辈下面（连同后代一起），排在最后 */
export function reparent(f: Family, id: string, newParentId: string): Family {
  const p = byId(f).get(id);
  if (!p) throw new Error('找不到这个人');
  if (!p.parentId) throw new Error('始祖不能改父辈');
  if (!byId(f).has(newParentId)) throw new Error('找不到新的父辈');
  if (descendants(f, id).has(newParentId)) throw new Error('不能挂到自己或自己的后代下面');
  if (p.parentId === newParentId) return f;
  const order = children(f, newParentId).length;
  return renumber(update(f, id, { parentId: newParentId, order }), p.parentId);
}

function renumber(f: Family, parentId: string): Family {
  const sibs = children(f, parentId).map((s) => s.id);
  return { ...f, people: f.people.map((x) => (x.parentId === parentId ? { ...x, order: sibs.indexOf(x.id) } : x)) };
}

export function search(f: Family, text: string): Person[] {
  const t = text.trim();
  return t ? f.people.filter((p) => p.name.includes(t)) : [];
}
