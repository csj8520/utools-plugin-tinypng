// tinypng.com 未公开接口三步：store 上传原图拿 key，process 压缩/转格式，GET 结果图落盘
// 与 services/api 的 lib/tinypng.ts 同款行为，但跑在 uTools 渲染层：
// - 跨域直连依赖 uTools webview 关闭 webSecurity（tinypng 无 CORS 头，预检 404 已实测）
// - UA 由 webview 自带（store 校验浏览器 UA，非浏览器 UA 会 403，无需手动设置）
import axios from 'axios';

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

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  jxl: 'image/jxl',
};

export interface CompressOptions {
  input: string;
  output: string;
  /** 目标格式 mime，缺省保持原格式；与原格式相同时不重复编码 */
  convert?: string;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
}

/** store → process → 下载落盘，进度：上传 0.02~0.4（字节级）、处理 0.5、下载 0.5~1（字节级） */
export async function compressImage({ input, output, convert, signal, onProgress }: CompressOptions) {
  const buf = await window.preload!.readFile(input);

  onProgress?.(0.02);

  const uploaded = await axios
    .post<StoreResult>('https://tinypng.com/backend/opt/store', buf, {
      headers: { 'Content-Type': 'image/png' },
      signal,
      onUploadProgress: e => onProgress?.(0.02 + (e.total ? e.loaded / e.total : 0) * 0.38),
    })
    .then(r => r.data);
  onProgress?.(0.4);
  if (uploaded.error) throw new Error(uploaded.message || uploaded.error);

  const originalType = MIME[input.split('.').pop()!.toLowerCase()] || 'application/octet-stream';
  const processed = await axios
    .post<ProcessResult>(
      'https://tinypng.com/backend/opt/process',
      {
        key: uploaded.key,
        originalType,
        originalSize: uploaded.size,
        convert: convert && convert !== originalType ? { type: convert } : undefined,
      },
      { signal },
    )
    .then(r => r.data);
  onProgress?.(0.5);
  if (processed.error) throw new Error(processed.message || processed.error);

  const { data } = await axios.get<ArrayBuffer>(processed.url, {
    responseType: 'arraybuffer',
    signal,
    onDownloadProgress: e => onProgress?.(0.5 + (e.total ? e.loaded / e.total : 0.5) * 0.5),
  });
  await window.preload!.writeFile(output, data);
  return { size: processed.size, type: processed.type, width: processed.width, height: processed.height, url: processed.url };
}
