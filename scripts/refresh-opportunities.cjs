// Read only what a guest sees in the pilot's job list, then verify the standalone detail page.
const { chromium } = require('playwright');
const { writeFile, rename } = require('node:fs/promises');
const path = require('node:path');

const origin = 'https://deeptalent-web-c-alpha-test.nx1.applysquare.net';
const searches = [
  ['大厂产品', '产品经理'], ['技术研发', '开发工程师'], ['法律', '法务'],
  ['财会', '审计'], ['咨询', '咨询顾问'], ['量化', '量化'], ['金融投资', '投资分析'],
];

async function readOpening(page, detail, direction, query) {
  await page.goto(origin + '/jobs?q=' + encodeURIComponent(query));
  const cards = page.locator('.op-content').filter({ has: page.locator('.op-title', { hasText: query }) });
  await cards.first().waitFor({ timeout: 10000 });
  for (const card of await cards.all()) {
    const title = (await card.locator('.op-title').innerText()).trim();
    const company = (await card.locator('.op-company').innerText()).split(' · ')[0].trim();
    const city = (await card.locator('.op-city').innerText()).trim();
    const education = (await card.locator('.op-conditions span').allTextContents()).find(s => /硕士|博士|本科|大学生|专科|大[一二三四]/.test(s));
    const deadline = (await card.locator('.op-deadline').innerText()).match(/^(\d{4}-\d\d-\d\d) 截止$/)?.[1];
    // When the source has only a date, stop advertising the job at the start of that day.
    if (!company || !city || !deadline || Date.parse(deadline + 'T00:00:00+08:00') <= Date.now()) continue;
    const [response] = await Promise.all([
      page.waitForResponse(r => r.status() === 200 && /^\/api\/jobs\/[a-zA-Z0-9_-]+$/.test(new URL(r.url()).pathname), { timeout: 10000 }),
      card.locator('.op-main').click(),
    ]);
    const id = new URL(response.url()).pathname.split('/').pop();
    const url = origin + '/jobs/' + id;
    await detail.goto(url);
    await detail.getByText(title, { exact: true }).first().waitFor();
    await detail.getByText(company, { exact: true }).first().waitFor();
    await detail.getByText(/申请截止时间/).filter({ hasText: deadline }).first().waitFor();
    await detail.getByText('复制投递链接', { exact: true }).first().waitFor();
    if (detail.url() !== url) throw Error('详情发生跳转');
    return { direction, id, title, company, city, education, deadline, checkedAt: new Date().toISOString() };
  }
}

async function main() {
  const browser = await chromium.launch({ channel: process.env.JBTI_BROWSER || 'chrome' });
  const rows = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const detail = await browser.newPage({ viewport: { width: 390, height: 844 } });
    detail.setDefaultTimeout(8000);
    for (const [direction, query] of searches) {
      try {
        const row = await readOpening(page, detail, direction, query);
        if (row) { rows.push(row); console.log(direction, row.title, row.deadline); }
      } catch (err) { console.warn(direction, err.message.split('\n')[0]); }
    }
  } finally { await browser.close(); }
  if (!rows.length) throw Error('没有核实任何岗位，保留上一次清单，由有效期决定展示');
  const target = path.join(__dirname, '../opportunities.json');
  await writeFile(target + '.tmp', JSON.stringify(rows, null, 2) + '\n');
  await rename(target + '.tmp', target);
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
