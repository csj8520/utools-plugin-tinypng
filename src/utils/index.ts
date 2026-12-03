export function bytes(bytes: number) {
  const sign = bytes < 0 ? '-' : '';
  const n = Math.abs(bytes);
  if (n === 0) return '0B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.floor(Math.log(n) / Math.log(k));
  return `${sign}${(n / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

const MIME_EXT: Record<string, string> = {
  'image/webp': '.webp',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/avif': '.avif',
  'image/jxl': '.jxl',
};

/** 计算压缩产物文件名（保留子目录前缀）；转换格式时批内同名目标（如 1.png 与 1.jpg 都转 webp）自动 -2、-3 递增避让 */
export function resolveTargets(names: string[], convert?: string): string[] {
  const ext = convert && MIME_EXT[convert];
  if (!ext) return names;
  const used = new Set<string>();
  return names.map(name => {
    const sep = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
    const dir = sep >= 0 ? name.slice(0, sep + 1) : '';
    const base = name.slice(dir.length).replace(/\.[^.]+$/, '');
    let target = `${base}${ext}`;
    let n = 1;
    while (used.has(target)) target = `${base}-${++n}${ext}`;
    used.add(target);
    return dir + target;
  });
}

export class Queue {
  private _list: Promise<any>[] = [];
  constructor(private max: number = 2) {}

  async push(promise: Promise<any>) {
    promise.finally(() => {
      const index = this._list.indexOf(promise);
      this._list.splice(index, 1);
    });

    this._list.push(promise);
    if (this._list.length >= this.max) await Promise.race([...this._list]);
    return Promise.resolve();
  }
  async finish() {
    return await Promise.all(this._list), Promise.resolve();
  }
}

// const a = new Queue(3);

// (async function () {
//   for (let i = 0; i < 10; i++) {
//     console.log(a._list);
//     await a.push(delay(Math.random() * 5000));
//     console.log(a._list);
//   }
//   await a.finish();
// })();
