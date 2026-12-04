import path from 'path';
import fs from 'fs/promises';

/** 路径中任一段是隐藏目录或 node_modules 就排除（按段匹配，绝对路径同样生效） */
export const excludeDirReg = /(^|[\\/])(\.[^\\/]*|node_modules)([\\/]|$)/i;

/** 单次扫描条目上限：目录遍历条目、拖入文件数、批次图片数共用，误拖根目录或大批文件时止损 */
export const SCAN_LIMIT = 100;

/** 收集 rootPath 下匹配 includeFile 的文件：rootPath 是文件时只判断它自身，是目录时递归；目录条目超上限返回 null */
export async function find(rootPath: string, includeFile: RegExp, exclude: RegExp): Promise<string[] | null> {
  const state = { count: 0, over: false };
  const walk = async (p: string): Promise<string[]> => {
    if (state.over || exclude.test(p)) return [];
    const stat = await fs.stat(p).catch(() => null);
    if (stat?.isFile()) return includeFile.test(p) ? [p] : [];
    if (!stat?.isDirectory()) return [];
    const children = await fs.readdir(p).catch(() => []);
    state.count += children.length;
    if (state.count > SCAN_LIMIT) {
      state.over = true;
      return [];
    }
    return (await Promise.all(children.map(name => walk(path.join(p, name))))).flat();
  };
  const result = await walk(rootPath);
  return state.over ? null : result;
}
