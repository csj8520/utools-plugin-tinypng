// pnpm build && node --test tests/scan.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const notices = [];
let selection;
globalThis.window = { addEventListener() {} };
globalThis.utools = {
  getPath: () => os.tmpdir(),
  onPluginEnter() {},
  onPluginOut() {},
  showOpenDialog: () => selection,
  showNotification: message => notices.push(message),
};
await import('../dist/preload.js');
const { pickImages, readFile } = window.preload;

async function pick(...paths) {
  selection = paths;
  notices.length = 0;
  return (await pickImages()).images;
}

async function directory(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tiny-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('显式选择隐藏路径，递归过滤隐藏项和依赖目录，排除 macOS 元数据', async t => {
  const dir = path.join(await directory(t), '.workbuddy', 'img');
  for (const name of ['a.PNG', '.avatar.png', '._a.png', '.hidden/b.png', 'node_modules/c.jpg', 'd.gif']) {
    const file = path.join(dir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'abc');
  }
  const stat = t.mock.method(fs, 'stat');
  const file = path.join(dir, 'a.PNG');
  assert.deepEqual((await pick(dir)).map(i => [i.path, i.size]), [[file, 3]]);
  assert.equal(stat.mock.calls.filter(c => c.arguments[0] === file).length, 1);
  assert.equal((await pick(file)).length, 1);
  assert.equal((await pick(path.join(dir, '.avatar.png'))).length, 1);
  assert.deepEqual(await pick(path.join(dir, '._a.png'), path.join(dir, 'd.gif')), []);
  assert.match(notices[0], /未找到可压缩的图片/);
});

test('区分空目录与读取失败，部分失败仍接收图片且限制通知长度', async t => {
  const dir = await directory(t);
  assert.deepEqual(await pick(dir), []);
  assert.match(notices[0], /未找到可压缩的图片/);
  const mock = t.mock.method(fs, 'readdir', async () => { throw new Error('EACCES'); });
  assert.deepEqual(await pick(dir), []);
  assert.match(notices[0], /无法访问/);
  mock.mock.restore();
  const file = path.join(dir, 'ok.png');
  await fs.writeFile(file, 'ok');
  const missing = ['a'.repeat(60), 'b', 'c', 'd'].map(name => path.join(dir, name));
  assert.equal((await pick(file, ...missing)).length, 1);
  assert.deepEqual(notices, ['无法访问，已跳过：' + 'a'.repeat(31) + '…、b、c等 4 项']);
});

test('累计超限整批拒绝且不授权，单目录恰好 100 项可用，101 项跳过', async t => {
  const root = await directory(t);
  const dir = path.join(root, 'images');
  await fs.mkdir(dir);
  await Promise.all(Array.from({ length: 100 }, (_, i) => fs.writeFile(path.join(dir, i + '.png'), 'x')));
  const extra = path.join(root, 'extra.png');
  await fs.writeFile(extra, 'x');
  assert.deepEqual(await pick(dir, extra), []);
  assert.match(notices[0], /最多处理 100/);
  assert.throws(() => readFile(extra), /路径越界/);
  assert.throws(() => readFile(path.join(dir, '0.png')), /路径越界/);
  assert.equal((await pick(dir)).length, 100);
  await fs.rename(extra, path.join(dir, 'extra.png'));
  assert.deepEqual(await pick(dir), []);
  assert.deepEqual(notices, ['「images」目录过大，已跳过']);
});

test('同名跳过的文件不额外授权', async t => {
  const a = path.join(await directory(t), 'a.jpg');
  const b = path.join(await directory(t), 'a.jpg');
  await fs.writeFile(a, 'first');
  await fs.writeFile(b, 'second');
  assert.equal((await pick(a, b)).length, 1);
  assert.equal((await readFile(a)).toString(), 'first');
  assert.throws(() => readFile(b), /路径越界/);
});
