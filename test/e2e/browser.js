// Headless Chrome checks for the e2e stack (run by run.sh inside the
// ghcr.io/puppeteer/puppeteer image, on the stack's Docker network). Chrome is
// pointed at the Caddy container for lachiegrant.xyz and accepts its throwaway
// certificate, so the pages load exactly as they do for a visitor: over TLS,
// with the real security headers (CSP included).
// Prints "ok <check>" / "FAIL <check>" lines for run.sh to count.
const puppeteer = require('puppeteer');

const BASE = 'https://lachiegrant.xyz';
const results = [];
const ok = (name, cond, detail) => results.push(`${cond ? 'ok' : 'FAIL'} ${name}${!cond && detail ? ` (${detail})` : ''}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function watch(page) {
    const problems = [];
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (m) => {
        // Chrome logs the 404 page's own status as a console error; that one is expected.
        const url = (m.location() && m.location().url) || '';
        if (m.type() === 'error' && !url.endsWith('/no-such-page')) problems.push(`console: ${m.text()} ${url}`);
    });
    page.on('requestfailed', (r) => problems.push(`failed: ${r.url()} ${r.failure() && r.failure().errorText}`));
    page.on('response', (r) => {
        // The 404 page itself is expected to be a 404.
        if (r.status() >= 400 && !r.url().endsWith('/no-such-page')) problems.push(`http ${r.status()}: ${r.url()}`);
    });
    return problems;
}

async function load(page, path) {
    const resp = await page.goto(BASE + path, { waitUntil: 'networkidle2', timeout: 30000 });
    await sleep(500);
    return resp;
}

(async () => {
    const browser = await puppeteer.launch({
        acceptInsecureCerts: true,
        // A throwaway container that only visits the test stack: no Chrome sandbox
        // (it can't start one under emulation, e.g. on Apple Silicon).
        args: ['--no-sandbox', '--host-resolver-rules=MAP lachiegrant.xyz caddy, MAP www.lachiegrant.xyz caddy'],
    });
    try {
        // Desktop
        const desk = await browser.newPage();
        await desk.setViewport({ width: 1440, height: 900 });
        const deskProblems = await watch(desk);

        let resp = await load(desk, '/');
        ok('desktop: home page loads over TLS', resp && resp.status() === 200, resp && resp.status());
        ok('desktop: the page sets a theme', !!(await desk.$eval('html', (h) => h.dataset.themePreset)));
        ok('desktop: no sideways scrolling', (await desk.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);

        // Theme menu: open it, pick Black, and the page switches.
        await desk.click('#theme-toggle');
        await sleep(400);
        const items = await desk.$$('.theme-menu__item');
        ok('desktop: the theme menu lists the themes', items.length >= 2, `${items.length} items`);
        const black = await desk.evaluateHandle(() =>
            [...document.querySelectorAll('.theme-menu__item')].find((i) => /black/i.test(i.textContent)));
        if (black && black.asElement()) {
            await black.asElement().click();
            await sleep(800);
            ok('desktop: picking Black switches the theme', (await desk.$eval('html', (h) => h.dataset.themePreset)) === 'dark');
        } else {
            ok('desktop: picking Black switches the theme', false, 'no Black item');
        }

        await sleep(2500);
        resp = await load(desk, '/code');
        ok('desktop: /code loads', resp && resp.status() === 200, resp && resp.status());
        const links = await desk.$$eval('a', (as) => as.map((a) => a.href));
        ok('desktop: /code links to GitHub and GitLab',
            links.some((h) => h.includes('github.com/')) && links.some((h) => h.includes('gitlab.com/')));

        await sleep(2500);
        resp = await load(desk, '/no-such-page');
        ok('desktop: unknown page is a themed 404', resp && resp.status() === 404 &&
            (await desk.content()).includes('does not exist') && !!(await desk.$('#theme-toggle')));

        ok('desktop: no errors or failed requests', deskProblems.length === 0, deskProblems.slice(0, 3).join(' | '));

        // Phone
        await sleep(2500);
        const phone = await browser.newPage();
        await phone.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        await phone.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
        const phoneProblems = await watch(phone);
        resp = await load(phone, '/');
        ok('phone: home page loads', resp && resp.status() === 200, resp && resp.status());
        ok('phone: no sideways scrolling', (await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
        const before = await phone.$eval('html', (h) => h.dataset.themePreset);
        await phone.tap('#theme-toggle');
        await sleep(800);
        const after = await phone.$eval('html', (h) => h.dataset.themePreset);
        ok('phone: tapping the theme button changes the theme', before !== after, `${before} -> ${after}`);
        ok('phone: no errors or failed requests', phoneProblems.length === 0, phoneProblems.slice(0, 3).join(' | '));
    } catch (e) {
        ok('browser checks ran to the end', false, e.message);
    } finally {
        await browser.close();
        console.log(results.join('\n'));
    }
})();
