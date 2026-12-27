// Bundles one host for the server and the browser and serves it: node serve.mjs <react-router|tanstack> <port>
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const [host, port] = process.argv.slice(2);
const common = { bundle: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'warning' };
// React Router 7 has its StaticRouter in the main package.
const major = host === 'react-router' ? Number(JSON.parse(readFileSync('node_modules/react-router/package.json', 'utf8')).version.split('.')[0]) : 0;
await build({ ...common, entryPoints: [`${host}.client.jsx`], outfile: 'out/client.js', platform: 'browser' });
await build({
    ...common, entryPoints: [`${host}.server.jsx`], outfile: 'out/server.mjs', platform: 'node', format: 'esm', packages: 'external',
    alias: { 'static-router': major >= 7 ? 'react-router' : 'react-router-dom/server.js' },
});
const { render } = await import(pathToFileURL(resolve('out/server.mjs')));
const client = readFileSync('out/client.js');

createServer(async (request, response) => {
    if (request.url === '/client.js') return response.setHeader('content-type', 'text/javascript').end(client);
    if (!request.url.startsWith('/w')) return response.writeHead(404).end();
    const answer = await render(new Request(`http://127.0.0.1:${port}${request.url}`));
    response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
}).listen(Number(port), '127.0.0.1');
