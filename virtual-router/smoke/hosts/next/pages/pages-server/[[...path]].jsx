import { Host } from '../../app-host.jsx';

export const getServerSideProps = async () => ({ props: {} });

export default function Page() {
    return <Host base="/pages-server" />;
}
