import path from 'path';
import fs from 'fs/promises';

/** 单次扫描条目上限：目录遍历条目、拖入文件数、批次图片数共用，误拖根目录或大批文件时止损 */
export const SCAN_LIMIT = 100;

/** 隐藏项和 node_modules 只在递归时过滤，显式选择的图片仍排除 macOS 元数据文件。 */
export async function find(rootPath: string, includeFile: RegExp) {
  let count = 0;
  let overLimit = false;
  const failed: string[] = [];
  type Image = { path: string; size: number };
  const walk = async (p: string): Promise<Image[]> => {
    if (overLimit) return [];
    let children: string[];
    try {
      const stat = await fs.stat(p);
      if (stat.isFile()) {
        return includeFile.test(p) && !path.basename(p).startsWith('._') ? [{ path: p, size: stat.size }] : [];
      }
      if (!stat.isDirectory()) return [];
      children = await fs.readdir(p);
    } catch {
      failed.push(path.basename(p));
      return [];
    }
    count += children.length;
    if (count > SCAN_LIMIT) {
      overLimit = true;
      return [];
    }
    const visible = children.filter(name => !name.startsWith('.') && name.toLowerCase() !== 'node_modules');
    return (await Promise.all(visible.map(name => walk(path.join(p, name))))).flat();
  };
  const images = await walk(path.resolve(rootPath));
  return { images: overLimit ? [] : images, failed, overLimit };
}
