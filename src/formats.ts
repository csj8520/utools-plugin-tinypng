/** 支持的图片格式全表，渲染层与 preload 共用；exts 是可识别的输入后缀，第一个同时用作输出后缀 */
export const FORMATS = [
  { mime: 'image/png', exts: ['png'], label: 'PNG' },
  { mime: 'image/jpeg', exts: ['jpg', 'jpeg'], label: 'JPEG' },
  { mime: 'image/webp', exts: ['webp'], label: 'WebP' },
  { mime: 'image/avif', exts: ['avif'], label: 'AVIF' },
  { mime: 'image/jxl', exts: ['jxl'], label: 'JXL' },
];

/** 图片文件后缀；plugin.json 里 6 个 files matcher 是同一清单的手写版（JSON 无法引用），新增格式要一并改 */
export const imageReg = new RegExp(`\\.(${FORMATS.flatMap(f => f.exts).join('|')})$`, 'i');

/** 输入后缀 → mime */
export const EXT_MIME: Record<string, string> = Object.fromEntries(FORMATS.flatMap(f => f.exts.map(ext => [ext, f.mime])));

/** mime → 输出后缀（带点） */
export const MIME_EXT: Record<string, string> = Object.fromEntries(FORMATS.map(f => [f.mime, `.${f.exts[0]}`]));

/** 文件的 mime，不认识的后缀返回 undefined */
export const mimeOf = (file: string) => EXT_MIME[file.split('.').pop()!.toLowerCase()];
