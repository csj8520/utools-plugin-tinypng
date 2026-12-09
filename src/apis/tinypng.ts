// tinypng.com 未公开接口三步：store 上传原图拿 key，process 压缩/转格式，GET 结果图落盘
// 与 services/api 的 lib/tinypng.ts 同款行为，但跑在 uTools 渲染层：
// - 跨域直连依赖 uTools webview 关闭 webSecurity（tinypng 无 CORS 头，预检 404 已实测）
// - UA 由 webview 自带（store 校验浏览器 UA，非浏览器 UA 会 403，无需手动设置）
import { mimeOf } from '../formats';

export interface StoreResult {
  error?: string;
  message?: string;
  key: string;
  url: string;
  size: number;
}

export interface ProcessResult {
  error?: string;
  message?: string;
  key: string;
  size: number;
  type: string;
  width: number;
  height: number;
  url: string;
}

export interface CompressOptions {
  input: string;
  output: string;
  /** 目标格式 mime，缺省保持原格式；与原格式相同时不重复编码 */
  convert?: string;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
}

/** store → process → 下载落盘，进度：上传 0.02→0.4（fetch 无上传进度事件，只有起止两点）、处理 0.5、下载 0.5~1（字节级） */
export async function compressImage({ input, output, convert, signal, onProgress }: CompressOptions) {
  const buf = await window.preload!.readFile(input);

  onProgress?.(0.02);

  const uploaded = await fetch('https://tinypng.com/backend/opt/store', {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: buf,
    signal,
  }).then(async r => {
    if (!r.ok) throw new Error(`上传失败：HTTP ${r.status}`);
    return (await r.json()) as StoreResult;
  });
  onProgress?.(0.4);
  if (uploaded.error) throw new Error(uploaded.message || uploaded.error);

  const originalType = mimeOf(input) || 'application/octet-stream';
  const processed = await fetch('https://tinypng.com/backend/opt/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: uploaded.key,
      originalType,
      originalSize: uploaded.size,
      convert: convert && convert !== originalType ? { type: convert } : undefined,
    }),
    signal,
  }).then(async r => {
    if (!r.ok) throw new Error(`压缩失败：HTTP ${r.status}`);
    return (await r.json()) as ProcessResult;
  });
  onProgress?.(0.5);
  if (processed.error) throw new Error(processed.message || processed.error);

  // 下载落盘走 preload（Node 侧，无 UA 校验），写文件原语不再对渲染层公开
  await window.preload!.downloadTo(processed.url, output, p => onProgress?.(0.5 + p * 0.5), signal);
  return { size: processed.size };
}
