import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

async function waitFor(label, predicate, timeout = 40_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await predicate();
    if (result) return result;
    await delay(400);
  }
  throw new Error('Timed out waiting for ' + label);
}

const target = await waitFor('installed WebView2 page', async () => {
  const response = await fetch('http://127.0.0.1:19479/json/list').catch(() => null);
  if (!response?.ok) return null;
  return (await response.json()).find(page => page.type === 'page' && page.url.includes('wails.localhost'));
});
const ws = new WebSocket(target.webSocketDebuggerUrl);
await once(ws, 'open');
let nextId = 0;
const pending = new Map();
ws.addEventListener('message', ({data}) => {
  const message = JSON.parse(data);
  const callback = pending.get(message.id);
  if (callback) {
    pending.delete(message.id);
    callback(message);
  }
});
async function evaluate(expression) {
  const id = ++nextId;
  const response = new Promise(resolve => pending.set(id, resolve));
  ws.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression, returnByValue: true}}));
  const {result, error} = await Promise.race([
    response, delay(10_000, {error: {message: 'CDP command timed out'}}, {ref: false}),
  ]);
  if (error || result.exceptionDetails) throw new Error(JSON.stringify(error || result.exceptionDetails));
  return result.result.value;
}

const content = Buffer.from('StreamVault Windows installer verification\r\n');
const server = createServer((req, res) => {
  if (req.url !== '/windows-release-test.txt') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {'Content-Type': 'text/plain', 'Content-Length': content.length});
  res.end(req.method === 'HEAD' ? undefined : content);
});
try {
  await waitFor('StreamVault UI', () => evaluate("Boolean(document.querySelector('.composer input'))"));
  console.log('Installed application launched with its WebView2 UI');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/windows-release-test.txt';
  await evaluate(`(() => {
    const input = document.querySelector('.composer input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(url)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor('enabled Add download button', () => evaluate("!document.querySelector('.composer button[type=submit]').disabled"));
  await evaluate("document.querySelector('.composer button[type=submit]').click()");
  const path = join(homedir(), 'Downloads', 'StreamVault', 'windows-release-test.txt');
  try {
    const bytes = await waitFor('completed test download', async () => {
      const data = await readFile(path).catch(() => null);
      return data?.length ? data : null;
    });
    assert.deepEqual(bytes, content);
  } catch (err) {
    console.log(await evaluate('document.body.innerText'));
    throw err;
  }
  await evaluate("[...document.querySelectorAll('[role=tab]')].find(tab => tab.textContent.includes('History')).click()");
  await waitFor('completed row in History', () => evaluate("document.querySelector('.job-history')?.textContent.includes('windows-release-test.txt')"));
  console.log('Download started in the installed UI, matched fixture bytes, and appeared in History');
  await evaluate("setTimeout(() => window.runtime.Quit(), 200)");
} finally {
  ws.close();
  server.close();
}
