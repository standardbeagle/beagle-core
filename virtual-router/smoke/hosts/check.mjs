// A browser over the embedded part in a real host: node check.mjs <port> <base>...
// Every base goes through the same steps: what the server sends, hydration, the host's links and Back, and
// the embedded part's own navigations, with the history entries each of them makes.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const [port, ...bases] = process.argv.slice(2);
const origin = `http://127.0.0.1:${port}`;
for (let tries = 0; ; tries++) {
    if (await fetch(origin).then(() => true, () => false)) break;
    assert(tries < 120, 'the host did not start');
    await new Promise((resolve) => setTimeout(resolve, 500));
}

const browser = await chromium.launch();
for (const base of bases) {
    const reads = !base.endsWith('plain');
    // The server knows the query unless the page was rendered at build time, and then not even the path in
    // the pages router.
    const served = await (await fetch(`${origin}${base}/a?q=1`)).text();
    if (base !== '/pages-static') {
        assert.match(served, /<h1>page a<\/h1>/, `${base}: served page`);
        assert.doesNotMatch(served, /<h1>start page/, `${base}: served page`);
    }
    if (reads && !base.endsWith('static')) assert.match(served, /query q=1</, `${base}: served query`);

    const page = await browser.newPage();
    const faults = [];
    page.on('console', async (message) => {
        if (message.type() !== 'error') return;
        const at = faults.push(message.text()) - 1;
        const parts = await Promise.all(message.args().map((arg) => arg.evaluate((value) => String(value?.stack ?? value)).catch(() => '')));
        if (parts.length) faults[at] = parts.join(' ');
    });
    page.on('pageerror', (error) => faults.push(String(error)));
    await page.addInitScript(() => {
        window.headings = [];
        new MutationObserver(() => {
            const heading = document.querySelector('h1')?.textContent;
            if (heading && heading !== window.headings.at(-1)) window.headings.push(heading);
        }).observe(document, { childList: true, subtree: true, characterData: true });
    });

    let entries;
    let before;
    const expectAt = async (step, address, added) => {
        const url = new URL(address, origin);
        const want = [`path ${url.pathname.slice(base.length)}`, `page ${url.pathname.slice(-1)}`,
            ...(reads ? [`query ${url.searchParams}`, `hash ${url.hash.slice(1)}`] : []), url.href].join('\n');
        const read = () => page.evaluate((reads) => [
            ...['#path', 'h1', ...(reads ? ['#query', '#hash'] : [])].map((at) => document.querySelector(at)?.textContent),
            location.href].join('\n'), reads);
        let seen;
        for (let tries = 0; tries < 50 && (seen = await read()) !== want; tries++) await page.waitForTimeout(100);
        assert.equal(seen, want, `${base}: ${step}; console: ${faults.join('\n')}`);
        // A second navigation in answer to the first would come now.
        await page.waitForTimeout(250);
        assert.equal(await read(), want, `${base}: after ${step}`);
        const length = await page.evaluate(() => history.length);
        if (added !== undefined) assert.equal(length - entries, added, `${base}: history entries of ${step}`);
        entries = length;
        // No address on the way that never was one, such as the new query with the old hash.
        const shown = await page.evaluate(() => (window.seen ?? []).splice(0));
        const target = address.slice(base.length);
        // Next.js mounts the page of another path anew, and tells its hash only after that.
        const known = [before, target, ...(base === '/w' ? [] : [target.split('#')[0]])];
        if (before) assert.deepEqual(shown.filter((at) => !known.includes(at)), [], `${base}: addresses shown by ${step} (${shown.join(' ')})`);
        before = target;
    };

    await page.goto(`${origin}${base}/a?q=1#top`);
    entries = await page.evaluate(() => history.length);
    await expectAt('first page', `${base}/a?q=1#top`, 0);
    if (base !== '/pages-static') assert.deepEqual(await page.evaluate(() => window.headings), ['page a'], `${base}: pages shown`);
    await page.click('#host-q9');
    await expectAt('host changes the query', `${base}/a?q=9`, 1);
    await page.goBack();
    await expectAt('Back', `${base}/a?q=1#top`, 0);
    await page.goForward();
    await expectAt('Forward', `${base}/a?q=9`, 0);
    await page.click('#in-q2');
    await expectAt('inside changes the query', `${base}/a?q=2`, 1);
    await page.goBack();
    await expectAt('Back over it', `${base}/a?q=9`, 0);
    if (reads) {
        await page.click('#in-q2');
        await expectAt('inside changes it again', `${base}/a?q=2`, 0);
    }
    await page.click('#in-b3');
    await expectAt('inside goes to a page with a query and hash', `${base}/b?q=3#x`);
    if (reads) {
        await page.click('#in-hash');
        await expectAt('inside changes the hash', `${base}/b#y`, 1);
        await page.goBack();
        await expectAt('Back over the hash', `${base}/b?q=3#x`, 0);
        await page.click('#in-b');
        await expectAt('inside clears the query', `${base}/b`, 0);
    }
    await page.click('#host-replace');
    await expectAt('host replaces', `${base}/b?q=8`, 0);
    if (base === '/w') {
        // The page in between may show for a moment, and what matters is that the router does not ask for it.
        before = undefined;
        await page.click('#host-redirected');
        await expectAt('host goes elsewhere and is redirected back', `${base}/b?q=8`, 1);
    }
    await page.reload();
    before = undefined;
    await expectAt('reload', `${base}/b?q=8`, 0);
    assert.deepEqual(faults, [], `${base}: console`);
    await page.close();
    console.log(`${base}: ok`);
}
await browser.close();
