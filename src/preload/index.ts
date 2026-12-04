import path from 'path';
import fs from 'fs/promises';

import { FORMATS, imageReg } from '../formats';
import { excludeDirReg, find, SCAN_LIMIT } from './utils';

const tempPath = path.join(utools.getPath('temp'), 'utools.tinypng');

/** preload 向渲染层推送批次的窗口事件名 */
export const BATCH_EVENT = 'tinypng-batch';

/** 扫描路径组装批次：图片后缀的文件直接收，目录递归收集；临时产物目录按批次时间戳隔离 */
export async function collect(paths: string[], convert?: string): Promise<TinypngConfig.List> {
  // 剪贴板里的截图等没有真实路径，直接忽略
  paths = paths.filter(Boolean);
  // 误拖大批文件：直接拒绝，避免逐个 stat
  const empty: TinypngConfig.List = { date: Date.now(), images: [], tempdir: '', convert };
  if (paths.length > SCAN_LIMIT) {
    utools.showNotification(`单次最多处理 ${SCAN_LIMIT} 张，请分批`);
    return empty;
  }
  const date = Date.now();
  const list: TinypngConfig.List = { date, images: [], tempdir: path.join(tempPath, String(date)), convert };
  let overLimit = false;
  for (const p of paths) {
    // 目录内的图片命名为「目录名/相对路径」，产物随之保留目录结构
    const basedir = path.dirname(p);
    const imgs = await find(p, imageReg, excludeDirReg);
    // 误拖了超大目录（如根目录）：跳过并提示，避免整树递归卡死
    if (!imgs) {
      overLimit = true;
      utools.showNotification(`「${path.basename(p)}」目录过大，已跳过`);
      continue;
    }
    for (const img of imgs) {
      const name = img.replace(basedir, '').replace(path.sep, '');
      const dup = list.images.find(it => it.path === img || it.name === name);
      // 同一文件重复出现（文件与其所在目录一起拖）直接去重；名称重复的产物会在临时目录互相覆盖，提示后跳过
      if (dup?.path === img) continue;
      if (dup) {
        utools.showNotification(`此文件名已被占用：“${name}” 跳过处理`);
        continue;
      }
      list.images.push({ name, path: img, size: (await fs.stat(img)).size, compress: { progress: 0 } });
    }
  }
  // 目录展开后的总量兜底：多个未超限的目录累加也可能超限
  if (list.images.length > SCAN_LIMIT) {
    utools.showNotification(`单次最多处理 ${SCAN_LIMIT} 张，请分批`);
    return empty;
  }
  // 拖了文件/文件夹但没有任何可压缩图片时给反馈，避免像插件坏了；超限跳过已有专属提示，不再叠加
  if (paths.length && !list.images.length && !overLimit) utools.showNotification('未找到可压缩的图片');
  return list;
}

utools.onPluginEnter(async ({ code, type, payload }) => {
  try {
    // 转换入口（tinypng-tojpeg 等）按 code 预设目标格式
    const convert = FORMATS.find(f => f.exts.some(ext => code === `tinypng-to${ext}`))?.mime;
    const paths =
      type === 'files' ? (payload as MatchFile[]).map(it => it.path) : type === 'window' ? [await utools.readCurrentFolderPath().catch(() => '')] : [];
    const list = await collect(paths, convert);
    // 关键词进入转换入口时没有文件，也推一个空批次，让渲染层给占位批次预设格式
    if (list.images.length || (!paths.length && convert)) window.dispatchEvent(new CustomEvent(BATCH_EVENT, { detail: list }));
  } catch (error) {
    utools.showNotification(String(error));
  }
});

utools.onPluginOut(async exit => {
  // 插件退出后清理缓存
  if (exit) await fs.rm(tempPath, { recursive: true, force: true });
});

export async function readDir(p: string) {
  const files = await fs.readdir(p);
  return files.map(it => path.join(p, it));
}

const exists = (p: string) => fs.stat(p).then(() => true, () => false);

/** 覆盖的落盘位置：产物以自己的文件名放进原图所在目录（转换格式时文件名会变） */
const targetOf = ([from, to]: [string, string]) => path.join(path.dirname(to), path.basename(from));

/** 转换改名的产物可能与目标目录里已有的文件同名。返回「目标位置已有文件」的下标 → 该文件名，供渲染层让用户决定覆盖或跳过 */
export async function existingTargets(files: [string, string][]): Promise<Record<number, string>> {
  const result: Record<number, string> = {};
  for (let i = 0; i < files.length; i++) {
    const target = targetOf(files[i]);
    if (target !== files[i][1] && (await exists(target))) result[i] = path.basename(target);
  }
  return result;
}

/** 覆盖原图：from 是临时产物（可能已转换格式），落盘到 to 同目录同名文件；扩展名变化时删除原文件（已删过则跳过，重复覆盖安全） */
export async function replaceFiles(files: [string, string][]) {
  for (const file of files) {
    const target = targetOf(file);
    await fs.copyFile(file[0], target);
    if (target !== file[1]) await fs.unlink(file[1]).catch((e: { code?: string }) => { if (e.code !== 'ENOENT') throw e; });
  }
}

export function readFile(p: string) {
  return fs.readFile(p);
}

export async function writeFile(p: string, data: ArrayBuffer) {
  const dir = path.dirname(p);
  const stat = await fs.stat(dir).catch(() => null);
  if (!stat?.isDirectory()) await fs.mkdir(dir, { recursive: true });
  return fs.writeFile(p, new Uint8Array(data), 'binary');
}
