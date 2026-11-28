import {createServer} from 'node:http';

const content = Buffer.from('StreamVault Windows installer verification\r\n');
createServer((req, res) => {
  if (req.url !== '/windows-release-test.txt') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {'Content-Type': 'text/plain', 'Content-Length': content.length});
  res.end(req.method === 'HEAD' ? undefined : content);
}).listen(19480, '127.0.0.1', () => console.log('Ready'));
