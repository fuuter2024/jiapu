// 通过 GitHub 接口把加密后的家谱文件写回仓库。只有对仓库有写权限的授权码才能成功。

import { REPO } from './config';

const TOKEN_KEY = 'jiapu.githubToken';
const api = `https://api.github.com/repos/${REPO.owner}/${REPO.name}/contents/${REPO.dataPath}`;

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string): void => localStorage.setItem(TOKEN_KEY, t.trim());
export const clearToken = (): void => localStorage.removeItem(TOKEN_KEY);

const headers = (token: string): HeadersInit => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
});

const utf8b64 = (s: string): string => {
  let bin = '';
  for (const c of new TextEncoder().encode(s)) bin += String.fromCharCode(c);
  return btoa(bin);
};

export class SaveError extends Error {}

/** 读仓库里这个文件当前的版本号（sha） */
async function currentSha(token: string): Promise<string> {
  const r = await fetch(`${api}?ref=${REPO.branch}`, { headers: headers(token), cache: 'no-store' });
  if (r.status === 401) throw new SaveError('GitHub 授权码无效或已过期，请重新设置');
  if (r.status === 404) throw new SaveError('这个授权码看不到家谱仓库，请确认授权码只授权了这个仓库且有读写权限');
  if (!r.ok) throw new SaveError(`读取仓库失败（${r.status}）`);
  return ((await r.json()) as { sha: string }).sha;
}

/** 提交新文件内容；返回提交后的网页链接 */
export async function save(fileText: string, message: string, token: string): Promise<string> {
  const sha = await currentSha(token);
  const r = await fetch(api, {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify({ message, content: utf8b64(fileText), sha, branch: REPO.branch }),
  });
  if (r.status === 403) throw new SaveError('这个授权码没有写入权限，请重新生成时勾选“内容：读写”');
  if (r.status === 409) throw new SaveError('仓库里的家谱刚被别处改过，请刷新页面后再改');
  if (!r.ok) throw new SaveError(`保存失败（${r.status}）`);
  const j = (await r.json()) as { commit: { html_url: string } };
  return j.commit.html_url;
}
