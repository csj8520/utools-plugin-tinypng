import path from 'path';
import fs from 'fs/promises';

/** 路径中任一段是隐藏目录或 node_modules 就排除（按段匹配，绝对路径同样生效） */
export const excludeDirReg = /(^|[\\/])(\.[^\\/]*|node_modules)([\\/]|$)/i;

/** 收集 rootPath 下匹配 includeFile 的文件：rootPath 是文件时只判断它自身，是目录时递归 */
export async function find(rootPath: string, includeFile: RegExp, exclude: RegExp): Promise<string[]> {
  if (exclude.test(rootPath)) return [];
  const stat = await fs.stat(rootPath).catch(() => null);
  if (stat?.isFile()) return includeFile.test(rootPath) ? [rootPath] : [];
  if (!stat?.isDirectory()) return [];
  const children = await fs.readdir(rootPath).catch(() => []);
  return (await Promise.all(children.map(name => find(path.join(rootPath, name), includeFile, exclude)))).flat();
}
