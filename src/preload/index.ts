import path from 'path';
import fs from 'fs/promises';
import { createReadStream, createWriteStream } from 'fs';

import { find, imageReg, excludeDirReg } from './utils';

const tempPath = path.join(utools.getPath('temp'), 'utools.tinypng');

/** 转换入口 feature.code → 目标格式 mime */
const CODE_CONVERT: Record<string, string> = {
  'tinypng-towebp': 'image/webp',
  'tinypng-tojpeg': 'image/jpeg',
  'tinypng-topng': 'image/png',
  'tinypng-toavif': 'image/avif',
  'tinypng-tojxl': 'image/jxl',
};

export async function handlePluginEnter({ code, type, payload }: Parameters<Parameters<typeof utools.onPluginEnter>[0]>[0]) {
  try {
    console.log('tempPath: ', tempPath);
    console.log('code, type, payload: ', code, type, payload);

    const stat = await fs.stat(tempPath).catch(() => null);
    if (!stat?.isDirectory()) await fs.mkdir(tempPath, { recursive: true });

    const date = Date.now();
    const config: TinypngConfig.List = {
      date,
      images: [],
      tempdir: path.join(tempPath, String(date)),
      // 转换入口预设目标格式；主入口/drop 进来为 undefined，由渲染层决定（空态选择或继承会话）
      convert: CODE_CONVERT[code],
    };

    const paths: string[] = [];
    if (type === 'files') {
      paths.push(...(payload as MatchFile[]).filter(it => it.path).map(it => it.path));
    } else if (type === 'window') {
      const curentDir = await utools.readCurrentFolderPath().catch(() => null);
      if (curentDir) paths.push(curentDir);
    }

    for (const it of paths) {
      if (excludeDirReg.test(it)) continue;
      const fileType = await fs.stat(it).catch(() => null);
      const images: string[] = [];
      let basedir: string = '';

      if (fileType?.isFile()) {
        if (!imageReg.test(it)) continue;
        images.push(it);
        basedir = path.dirname(it);
      } else if (fileType?.isDirectory()) {
        basedir = path.dirname(it);
        images.push(...(await find(it, imageReg, excludeDirReg)));
      }

      for (const img of images) {
        const name = img.replace(basedir, '').replace(path.sep, '');
        const nameExist = config.images.some(it => it.name === name);
        if (nameExist) {
          utools.showNotification(`此文件名已被占用：“${name}” 跳过处理`);
          continue;
        }
        config.images.push({
          name,
          path: img,
          size: (await fs.stat(img)).size,
          compress: { progress: 0 },
        });
      }
    }
    if (config.images.length === 0) {
      // 关键词进入转换入口：没有文件也分发，让渲染层给占位批次预设格式
      if (CODE_CONVERT[code]) {
        window.dispatchEvent(new CustomEvent('tinyping-compression', { detail: { ...config, images: [] } }));
      } else if (paths.length > 0) {
        // 拖了文件/文件夹但没有任何可压缩图片时给反馈，避免像插件坏了
        utools.showNotification('未找到可压缩的图片');
      }
      return;
    }

    window.dispatchEvent(new CustomEvent('tinyping-compression', { detail: config }));
  } catch (error) {
    utools.showNotification(String(error));
  }
}

utools.onPluginEnter(handlePluginEnter);

utools.onPluginOut(async exit => {
  if (!exit) return;
  // 插件退出后清理缓存
  const dir = await fs.readdir(tempPath);
  for (const name of dir) {
    const file = path.join(tempPath, name);
    const stat = await fs.stat(file);
    stat.isFile() ? await fs.unlink(file) : await fs.rm(file, { recursive: true });
  }
});

export async function readDir(p: string) {
  const files = await fs.readdir(p);
  return files.map(it => path.join(p, it));
}

/** 覆盖原图：from 是临时产物（可能已转换格式），落盘到 to 同目录同名文件；扩展名变化时删除原文件（已删过则跳过，重复覆盖安全） */
export async function replaceFiles(files: [string, string][]) {
  for (const [from, to] of files) {
    const target = path.join(path.dirname(to), path.basename(from));
    await new Promise((res, rej) => createReadStream(from).pipe(createWriteStream(target)).on('close', res).on('error', rej));
    if (target !== to) await fs.unlink(to).catch((e: { code?: string }) => { if (e?.code !== 'ENOENT') throw e; });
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
