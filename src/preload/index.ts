import path from 'path';
import fs from 'fs/promises';

import { FORMATS, imageReg } from '../formats';
import { excludeDirReg, find, SCAN_LIMIT } from './utils';

/** 临时产物根目录：getPluginTempPath 不可用（7.x 无此 API；8.x 目录已存在时 mkdir 实测抛 EEXIST），用共享 temp 自建子目录，批次按时间戳隔离 */
const tempPath = path.join(utools.getPath('temp'), 'utools.tinypng');

// 共享 temp 无自动清理，插件退出时手动删
utools.onPluginOut(async exit => {
  if (exit) await fs.rm(tempPath, { recursive: true, force: true });
});

/** preload 向渲染层推送批次的窗口事件名 */
export const BATCH_EVENT = 'tinypng-batch';

/**
 * 本会话允许操作的输入根，只由 preload 内部的可信输入（系统拖拽、对话框、onPluginEnter）扫描出图片后登记，
 * 渲染层传不进任何路径（商店审核要求：暴露给渲染层的 fs 操作不得按任意路径执行，须收窄到输入与插件临时目录）。断言失败一律抛错
 */
const allowedRoots = new Set<string>();

/** 系统拖拽的待处理路径队列：preload 在捕获阶段直接从受信任的 drop 事件取路径（合成事件的 isTrusted 恒为 false，伪造不了），渲染层只领批次、传不进路径 */
const dropped: string[][] = [];
window.addEventListener(
  'drop',
  e => {
    if (!e.isTrusted) return;
    const paths = Array.from(e.dataTransfer?.files ?? [], file => file.path).filter(Boolean);
    if (paths.length) dropped.push(paths);
  },
  true
);

/** p 是否位于 root 内（含相等）；resolve 归一后再算相对路径，挡住 .. 逃逸与前缀相似目录（/a/b vs /a/bc） */
function under(root: string, p: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(p));
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}

function assertInTemp(p: string) {
  if (!under(tempPath, p)) throw new Error(`路径越界（仅允许临时目录）：${p}`);
}

function assertInScope(p: string) {
  if (!under(tempPath, p) && ![...allowedRoots].some(root => under(root, p))) throw new Error(`路径越界：${p}`);
}

/** 扫描路径组装批次：图片后缀的文件直接收，目录递归收集；临时产物目录按批次时间戳隔离。paths 只来自 preload 内部的可信输入 */
async function collect(paths: string[], convert?: string): Promise<TinypngConfig.List> {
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
    // 只登记真正扫出图片的目录为允许操作的根，后续读原图/覆盖落盘只在这些目录与临时目录内进行（非图片、超限跳过的路径不登记）
    imgs.forEach(img => allowedRoots.add(path.dirname(img)));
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
  if (paths.length && !list.images.length && !overLimit) {
    const failed: string[] = [];
    for (const p of paths) {
      if (!(await fs.stat(p).then(() => true, () => false))) failed.push(path.basename(p));
    }
    const detail = failed.length
      ? `以下路径无法访问：${failed.join('、')}`
      : `仅支持 ${FORMATS.flatMap(f => f.exts).join('/')}：${paths.map(p => path.basename(p)).join('、')}`;
    utools.showNotification(`未找到可压缩的图片（${detail}）`);
  }
  return list;
}

/** 渲染层领取一条系统拖拽扫描成的批次，没有待处理的拖拽返回 null；路径由上面的 drop 监听取得，不经渲染层之手 */
export async function collectDropped(): Promise<TinypngConfig.List | null> {
  const paths = dropped.shift();
  return paths ? collect(paths) : null;
}

/** 渲染层点击上传：对话框由 preload 调起，选中的路径不经渲染层之手，取消选择返回 null（macOS 的对话框不能同时选文件和目录） */
export async function pickImages(): Promise<TinypngConfig.List | null> {
  const paths = utools.showOpenDialog({ properties: ['openFile', 'openDirectory', 'multiSelections'] });
  if (!paths?.length) return null;
  return collect(paths);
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

export async function readDir(p: string) {
  assertInTemp(p);
  const files = await fs.readdir(p);
  return files.map(it => path.join(p, it));
}

const exists = (p: string) => fs.stat(p).then(() => true, () => false);

/** 覆盖的落盘位置：产物以自己的文件名放进原图所在目录（转换格式时文件名会变） */
const targetOf = ([from, to]: [string, string]) => path.join(path.dirname(to), path.basename(from));

/** 转换改名的产物可能与目标目录里已有的文件同名。返回「目标位置已有文件」的下标 → 该文件名，供渲染层让用户决定覆盖或跳过 */
export async function existingTargets(files: [string, string][]): Promise<Record<number, string>> {
  // 先整批断言（from 限临时目录、to 与其落点限输入范围）再动 fs
  for (const file of files) {
    assertInTemp(file[0]);
    assertInScope(file[1]);
    assertInScope(targetOf(file));
  }
  const result: Record<number, string> = {};
  for (let i = 0; i < files.length; i++) {
    const target = targetOf(files[i]);
    if (target !== files[i][1] && (await exists(target))) result[i] = path.basename(target);
  }
  return result;
}

/** 覆盖原图：from 是临时产物（可能已转换格式），落盘到 to 同目录同名文件；扩展名变化时删除原文件（已删过则跳过，重复覆盖安全） */
export async function replaceFiles(files: [string, string][]) {
  // 先整批断言（from 限临时目录、to 与其落点限输入范围）再动 fs，不做一半留脏状态
  for (const file of files) {
    assertInTemp(file[0]);
    assertInScope(file[1]);
    assertInScope(targetOf(file));
  }
  for (const file of files) {
    const target = targetOf(file);
    await fs.copyFile(file[0], target);
    if (target !== file[1]) await fs.unlink(file[1]).catch((e: { code?: string }) => { if (e.code !== 'ENOENT') throw e; });
  }
}

export function readFile(p: string) {
  assertInScope(p);
  return fs.readFile(p);
}

/** 下载产物落盘：下载源仅限 tinypng.com 及其子域的 https（防渲染层把任意地址当下载源），产物只许写临时目录（写文件收进业务接口，不暴露任意 writeFile）；下载无 UA 校验，在 Node 侧跑，上传仍留渲染层借 webview 浏览器 UA */
export async function downloadTo(url: string, output: string, onProgress?: (p: number) => void, signal?: AbortSignal) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !(hostname === 'tinypng.com' || hostname.endsWith('.tinypng.com'))) throw new Error(`下载源不在白名单：${url}`);
  assertInTemp(output);
  // fetch 对 4xx/5xx 不抛错，需自查；没有进度事件，手动读流按 Content-Length 换算，缺失时给固定中点
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) throw new Error(`下载失败：HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length'));
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(total ? loaded / total : 0.5);
  }
  const dir = path.dirname(output);
  const stat = await fs.stat(dir).catch(() => null);
  if (!stat?.isDirectory()) await fs.mkdir(dir, { recursive: true });
  const buf = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let offset = 0;
  for (const c of chunks) {
    buf.set(c, offset);
    offset += c.byteLength;
  }
  return fs.writeFile(output, buf);
}
