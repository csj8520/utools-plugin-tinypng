import { MIME_EXT } from '../formats';

export function bytes(bytes: number) {
  const sign = bytes < 0 ? '-' : '';
  const n = Math.abs(bytes);
  if (n === 0) return '0B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.floor(Math.log(n) / Math.log(k));
  return `${sign}${(n / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

/** 计算压缩产物的相对路径（保留子目录前缀）；产物同名时记入 conflicts（下标 → 原因），由调用方拦截提示 */
export function resolveTargets(names: string[], convert?: string): { targets: string[]; conflicts: Map<number, string> } {
  const ext = convert && MIME_EXT[convert];
  if (!ext) return { targets: names, conflicts: new Map() };

  const claimed = new Map<string, number>();
  const targets: string[] = [];
  const conflicts = new Map<number, string>();
  names.forEach((name, i) => {
    // 目标后缀与原后缀只差大小写（IMG.JPG 转 jpeg）时保留原名：不区分大小写的文件系统上两者是同一个文件
    const target = name.toLowerCase().endsWith(ext) ? name : name.replace(/\.[^./\\]+$/, '') + ext;
    // 按小写比较：macOS/Windows 上 Logo.webp 与 logo.webp 是同一个文件
    const key = target.toLowerCase();
    const prev = claimed.get(key);
    if (prev === undefined) {
      claimed.set(key, i);
      targets.push(target);
    } else {
      conflicts.set(i, `与 ${names[prev]} 的产物同名（${target}）`);
      targets.push('');
    }
  });
  return { targets, conflicts };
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
    await Promise.all(this._list);
  }
}
