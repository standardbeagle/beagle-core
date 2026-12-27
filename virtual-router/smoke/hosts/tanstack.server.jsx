import { createRequestHandler, renderRouterToString, RouterServer } from '@tanstack/react-router/ssr/server';
import { createAppRouter } from './tanstack.jsx';

export const render = (request) => createRequestHandler({ request, createRouter: createAppRouter })(
    ({ responseHeaders, router }) => renderRouterToString({ responseHeaders, router, children: <RouterServer router={router} /> }));
