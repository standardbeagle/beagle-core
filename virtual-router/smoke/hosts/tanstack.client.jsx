import { hydrateRoot } from 'react-dom/client';
import { RouterClient } from '@tanstack/react-router/ssr/client';
import { createAppRouter } from './tanstack.jsx';

hydrateRoot(document, <RouterClient router={createAppRouter()} />);
