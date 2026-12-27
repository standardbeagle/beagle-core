// Rendered at build time without its address, which the browser fills in after hydration.
import { Host } from '../../app-host.jsx';

export default function Page() {
    return <Host base="/pages-static" />;
}
