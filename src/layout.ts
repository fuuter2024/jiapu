// 世系图排版：每一世一行，名字竖排，父辈居中在子女上方（同传统世系图）。

import { type Family, type Person, byId, children, descendants, root } from './model';

export const BOX_W = 34;
export const GAP = 16;
export const CHAR_H = 22;
export const BOX_PAD = 16;
export const ROW_H = 150;
export const LEFT = 90; // 左侧留给“几世”标签
export const TOP = 60;

export interface NodeBox {
  person: Person;
  x: number; // 方框中心
  y: number; // 方框顶边
  h: number;
  gen: number;
}

export interface Branch {
  parentX: number;
  parentBottom: number;
  barY: number;
  childXs: number[];
  childTop: number;
}

export interface Layout {
  nodes: NodeBox[];
  branches: Branch[];
  width: number;
  height: number;
  firstGen: number;
  lastGen: number;
}

export const boxHeight = (name: string): number => Math.max(2, [...name].length) * CHAR_H + BOX_PAD;

/**
 * focusId 为空：整棵树。
 * 不为空：始祖到该人的一路祖辈（每一辈的兄弟姐妹也画出来但不展开）+ 该人的全部后代。
 */
export function layout(f: Family, focusId: string | null = null): Layout {
  const m = byId(f);
  const top = root(f);
  const chain = new Set<string>();
  const subtree = focusId ? descendants(f, focusId) : null;
  if (focusId) {
    let p = m.get(focusId);
    while (p) {
      chain.add(p.id);
      p = p.parentId ? m.get(p.parentId) : undefined;
    }
  }
  const visibleKids = (id: string): Person[] => {
    if (!focusId) return children(f, id);
    if (subtree!.has(id) || (chain.has(id) && id !== focusId)) return children(f, id);
    return [];
  };

  const nodes: NodeBox[] = [];
  const branches: Branch[] = [];
  let nextX = LEFT + BOX_W / 2;
  let lastGen = f.rootGeneration;

  const place = (p: Person, depth: number): number => {
    const gen = f.rootGeneration + depth;
    lastGen = Math.max(lastGen, gen);
    const kids = visibleKids(p.id);
    let x: number;
    if (kids.length === 0) {
      x = nextX;
      nextX += BOX_W + GAP;
    } else {
      const xs = kids.map((k) => place(k, depth + 1));
      x = (xs[0] + xs[xs.length - 1]) / 2;
      const y = TOP + depth * ROW_H;
      const h = boxHeight(p.name);
      branches.push({ parentX: x, parentBottom: y + h, barY: TOP + (depth + 1) * ROW_H - 22, childXs: xs, childTop: TOP + (depth + 1) * ROW_H });
    }
    nodes.push({ person: p, x, y: TOP + depth * ROW_H, h: boxHeight(p.name), gen });
    return x;
  };
  place(top, 0);

  return {
    nodes,
    branches,
    width: nextX + 40,
    height: TOP + (lastGen - f.rootGeneration + 1) * ROW_H,
    firstGen: f.rootGeneration,
    lastGen,
  };
}
