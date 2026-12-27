import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'static-router';
import { App } from './react-router.jsx';

export async function render(request) {
    const { pathname, search } = new URL(request.url);
    const html = renderToString(<StrictMode><StaticRouter location={pathname + search}><App /></StaticRouter></StrictMode>);
    return new Response(`<!doctype html><title>host</title><div id="root">${html}</div><script src="/client.js"></script>`,
        { headers: { 'content-type': 'text/html' } });
}
