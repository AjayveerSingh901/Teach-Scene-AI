import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

const {outputFiles} = await build({
  entryPoints: ['scripts/browser-export/client.jsx'], bundle:true, write:false,
  format:'esm', platform:'browser', minify:true, define:{'process.env.NODE_ENV':'"production"'},
});
const html = await readFile(new URL('index.html', import.meta.url));
const port = Number(process.env.BROWSER_EXPORT_PORT || 32652);
const host = '127.0.0.1:' + port;
createServer(async (req, res) => {
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  if (req.headers.host !== host || req.method !== 'GET') return res.writeHead(403).end();
  const send = (type, body) => res.writeHead(200, {'Content-Type':type,'Cache-Control':'no-store'}).end(body);
  const path = req.url.split('?')[0];
  if (path === '/') return send('text/html; charset=utf-8', html);
  if (path === '/client.js') return send('text/javascript',outputFiles[0].contents);
  if (/^\/(lift|eclipse)\/(timeline\.json|audio\/scene_[1-4]\.wav)$/.test(path)) {
    try {
      const data = await readFile('artifacts/browser-export'+path);
      if (path.endsWith('.json')) return send('application/json', data);
      res.setHeader('Accept-Ranges','bytes');
      if (!req.headers.range) return send('audio/wav', data);
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      const start = Number(range?.[1]);
      const end = Math.min(Number(range?.[2] || data.length-1),data.length-1);
      if (!range || start > end) return res.writeHead(416,{'Content-Range':'bytes */'+data.length}).end();
      return res.writeHead(206,{'Content-Type':'audio/wav','Content-Length':end-start+1,
        'Content-Range':'bytes '+start+'-'+end+'/'+data.length}).end(data.subarray(start,end+1));
    } catch { /* The user can prepare the fixtures before retrying. */ }
  }
  res.writeHead(404).end();
}).listen(port,'127.0.0.1',()=>console.log('Local browser export at http://'+host));
