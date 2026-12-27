// An app that does not use the query or hash hooks: its page stays static, with no Suspense to add.
import { Host } from '../../../app-host.jsx';

export const dynamicParams = false;
export const generateStaticParams = () => [{ path: ['a'] }, { path: ['b'] }];

export default function Page() {
    return <Host base="/app-plain" reads={false} />;
}
