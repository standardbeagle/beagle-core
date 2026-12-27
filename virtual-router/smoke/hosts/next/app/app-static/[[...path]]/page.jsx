import { Host } from '../../../app-host.jsx';

export const generateStaticParams = () => [{ path: ['a'] }, { path: ['b'] }];

export default function Page() {
    return <Host base="/app-static" reads="suspended" />;
}
