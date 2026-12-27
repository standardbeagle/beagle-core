import { Host } from '../../../app-host.jsx';

export const dynamic = 'force-dynamic';

export default function Page() {
    return <Host base="/app-server" />;
}
