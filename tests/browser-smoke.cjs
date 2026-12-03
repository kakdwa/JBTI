/* Run with a local Playwright installation and `node scripts/dev-server.mjs` running. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.JBTI_TEST_URL || 'http://127.0.0.1:8765';
const errors = [];
async function quiz(p, choice = 'match') {
  await p.locator('#start-btn').click();
  for (let i = 0; i < 15; i++) {
    await p.waitForFunction(n => document.getElementById('q-no').textContent === String(n), i + 1);
    const opt = i === 12 ? 1 : i === 14 ? (choice === 'odyssey' ? 1 : 3) : i === 4 && choice === 'radar' ? 2 : 0;
    await p.locator('#q-opts .opt').nth(opt).click();
    await p.waitForTimeout(170);
  }
  if(choice==='match'){
    await p.locator('#dream-chips').getByRole('button',{name:'还没想好'}).click();
    await p.locator('#s-result.on').waitFor();
    assert.equal(await p.locator('.score-block').isVisible(),false);
    await p.reload();
    await p.locator('#resume-btn').click();
    await p.getByRole('button',{name:'想好了，选个岗位再算'}).click();
  }
  await p.locator('#dream-input').fill('软件开发');
  await p.getByRole('button', { name: '揭晓我的求职人格' }).click();
  await p.locator('#s-result.on').waitFor();
  await p.getByRole('button',{name:'说真的，我找工作最容易卡在哪？'}).click();
  await p.locator('#probe-chips .chip').first().click();
  await p.locator('#probe-input').fill('不要出现在分享卡上的私密顾虑');
  await p.getByRole('button', { name: '看我的求职建议', exact: true }).click();
  await p.locator('#s-result.on').waitFor();
  await p.waitForFunction(() => window.__JBTI__.getReport()?.mode === 'local');
}
(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.JBTI_BROWSER || 'chrome' });
  try {
    const a = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const b = await browser.newContext({ viewport: { width: 390, height: 844 } });
    for (const ctx of [a, b]) {
      await ctx.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined }); });
      ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    }
    const pa = await a.newPage(); await pa.goto(base);
    assert.equal(await pa.locator('button.album-tile').count(),16);
    assert.equal(await pa.locator('.sealed').count(),2);
    await pa.locator('button.album-tile').first().click();
    await pa.getByText('测测我是不是这款').waitFor();
    await pa.keyboard.press('Escape');
    await quiz(pa);
    assert.equal(await pa.locator('#job-note').isVisible(),false);
    assert.equal(await pa.evaluate(() => __JBTI__.getReport().route), 'match');
    const evidence=await pa.locator('#receipt-answer').innerText();
    assert.ok(await pa.evaluate(t=>__JBTI__.QUESTIONS.some((q,i)=>q.o[__JBTI__.S.ans[i]].t===t),evidence));
    assert.equal(await pa.locator('#friend-verdict').isVisible(),false);
    assert.equal(await pa.locator('#answer-evidence li').count(), 2);
    assert.match(await pa.locator('#score-explain').innerText(), /「软件开发」。分数越高，表示你在情境题里选的做法越贴近这个目标/);
    assert.match(await pa.locator('.score-label').innerText(), /理想工作接近度[\s\S]*JB 浓度/);
    assert.match(await pa.locator('.roast-sign').innerText(), /JB测试官/);
    const scoring = await pa.evaluate(() => ({jb:__JBTI__.S.jb,km:__JBTI__.S.km,expected:__JBTI__.core.distance(__JBTI__.S.jb),high:__JBTI__.grade(90,'GMSI'),low:__JBTI__.grade(10,'GMSI')}));
    assert.equal(scoring.km,scoring.expected);
    assert.equal(scoring.high,'还在谱上（稀有）');assert.equal(scoring.low,'离谱到家了');
    assert.equal(await pa.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await pa.screenshot({ path: '/private/tmp/jbti-result-mobile.png', fullPage: true });
    await pa.locator('details.combo summary').click();
    await pa.getByLabel('我的 MBTI').selectOption('INTJ');
    await pa.getByLabel('我的星座').selectOption('双鱼');
    await pa.getByText('听听我的内心戏').click();
    assert.match(await pa.locator('#combo-out').innerText(), /INTJ × 双鱼座[\s\S]*你在第/);
    await pa.locator('details.combo summary').click();
    await pa.locator('#action-cta').click();
    assert.match(await pa.locator('#modal-desc').innerText(), /还没接通/);
    await pa.keyboard.press('Escape');
    const hostCode=await pa.evaluate(()=>__JBTI__.S.persona.code);
    // Even before preparing an online invite, copy and pre-rendered cards need the sender's type.
    const earlyCopy=await pa.evaluate(()=>shareTexts().wx);
    assert.equal(new URL(earlyCopy.split(' ').at(-1)).searchParams.get('card'),hostCode);
    await pa.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedShare=text}}});
      const encode=qrMake;
      qrMake=url=>{window.lastQrURL=url;return encode(url)};
    });
    await pa.locator('.share-zone>.cta').click();
    await pa.locator('#share-mask.on').waitFor();
    await pa.locator('[data-copy=wx]').click();
    const wx=await pa.evaluate(()=>window.copiedShare);
    const recipientURL=new URL(wx.split(' ').at(-1));
    assert.equal(recipientURL.searchParams.get('card'),hostCode);
    assert.ok(recipientURL.searchParams.get('invite'));
    assert.equal(await pa.evaluate(()=>window.lastQrURL),recipientURL.href);
    const recipient=await b.newPage();
    await recipient.route('**/social/read',r=>r.abort());
    await recipient.goto(recipientURL.href);
    assert.equal(await recipient.locator('#job-note').isVisible(),false);
    await recipient.locator('.friend-card').getByRole('heading',{name:await pa.locator('#p-name').innerText(),exact:true}).waitFor();
    await recipient.getByRole('button',{name:'重试在线邀请'}).waitFor();
    await recipient.close();
    assert.match(await pa.locator('#share-img').getAttribute('src'), /^blob:/);
    assert.ok(await pa.locator('#share-img').evaluate(img => img.complete && img.naturalWidth === 1500));
    await pa.locator('#share-img').screenshot({ path: '/private/tmp/jbti-card.png' });
    await pa.screenshot({ path: '/private/tmp/jbti-share.png' });
    await pa.keyboard.press('Escape');
    await pa.getByRole('button', { name: '查查我的 offer 对家 ↗', exact: true }).click();
    await pa.locator('#modal-note input').waitFor();
    const invite = await pa.locator('#modal-note input').inputValue();
    assert.match(invite, /invite=/); assert.ok(!invite.includes('duo='));
    await pa.keyboard.press('Escape');
    const pb = await b.newPage(); await pb.goto(invite); await pb.locator('#invite-panel > h3').waitFor();
    const opening={direction:'技术研发',id:'test-opening-1',title:'测试用软件开发岗位',company:'测试公司',city:'北京市',checkedAt:new Date().toISOString(),deadline:'2099-01-01'};
    let directory=[{...opening,deadline:'2000-01-01'},{...opening,checkedAt:'2000-01-01T00:00:00Z'},opening];
    await pb.route('**/opportunities.json',r=>r.fulfill({json:directory}));
    await quiz(pb, 'radar'); await pb.waitForTimeout(300);
    await pb.locator('#job-note').waitFor();
    assert.equal(await pb.locator('#job-title').innerText(),opening.title);
    assert.match(await pb.locator('#job-aside').innerText(),/偶遇制/);
    const handoff=await b.newPage();
    await handoff.route('**/opportunities.json',r=>r.fulfill({json:directory}));
    await handoff.route('https://deeptalent-web-c-alpha-test.nx1.applysquare.net/jobs/**',r=>r.fulfill({body:'job detail'}));
    await handoff.goto(base);await handoff.locator('#resume-btn').click();
    await handoff.locator('#job-open').click();
    assert.equal(handoff.url(),'https://deeptalent-web-c-alpha-test.nx1.applysquare.net/jobs/test-opening-1');
    directory=directory.slice(0,2);
    await handoff.goto(base);await handoff.locator('#resume-btn').click();
    await handoff.waitForLoadState('networkidle');
    assert.equal(await handoff.locator('#job-note').isVisible(),false);
    await handoff.close();
    assert.match(await pb.locator('#duo-card-sub').innerText(), /报告已保存/);
    await pa.getByRole('button', { name: '刷新回音', exact: true }).click();
    await pa.getByRole('button', { name: '查看双人判词', exact: true }).first().click();
    assert.equal(await pa.locator('#duo-title').innerText(), await pb.locator('#duo-title').innerText());
    await pa.locator('#share-duo').click(); await pa.locator('#share-mask.on').waitFor();
    await pa.keyboard.press('Escape');
    // Both refresh persistence and one-click use of saved results.
    await pb.reload(); await pb.getByRole('button', { name: '用上次结果直接接受调查' }).click();
    await pb.locator('#s-result.on').waitFor(); assert.equal(await pb.locator('#answer-evidence li').count(), 2);
    await pa.getByRole('button', { name: '问问朋友，我真这样吗？' }).click();
    await pa.locator('#modal-note input').waitFor(); const proof = await pa.locator('#modal-note input').inputValue(); await pa.keyboard.press('Escape');
    await pb.goto(proof);
    const picks=pb.locator('#invite-panel > .vote-options button');
    assert.equal(await picks.count(),3);
    await pb.screenshot({ path: '/private/tmp/jbti-v3-friend.png' });
    await pb.getByLabel('你的昵称').fill('阿杰');
    await picks.nth(1).click();
    await pb.getByText(/回音已送到/).waitFor();
    await pa.getByRole('button', { name: '刷新回音', exact: true }).click();
    const echoes=pa.locator('#friend-verdict');
    await echoes.getByText(/阿杰觉得我像/).waitFor();
    assert.equal(await echoes.locator('q').textContent(),await picks.nth(1).locator('span').textContent());
    // Capture the literal text rendered onto the public PNG, independently of share captions.
    await pa.evaluate(()=>{
      const draw=CanvasRenderingContext2D.prototype.fillText;
      window.drawn=[];
      CanvasRenderingContext2D.prototype.fillText=function(text,...args){window.drawn.push(text);return draw.call(this,text,...args)};
    });
    await pa.evaluate(()=>window.scrollTo(0,0));
    await pa.screenshot({path:'/private/tmp/jbti-echo-live.png'});
    await pa.evaluate(()=>window.drawn=[]);
    await echoes.getByRole('button',{name:/晒这条分歧/}).click();
    await pa.locator('#share-mask.on').waitFor();
    const toggle=pa.getByLabel('在卡上显示朋友昵称「阿杰」');
    assert.equal(await toggle.isChecked(),false);
    for(const named of [false,true,false]){
      if(await toggle.isChecked()!==named){
        await pa.evaluate(()=>window.drawn=[]);
        await toggle.setChecked(named);
        await pa.waitForFunction(()=>!document.getElementById('echo-name-check').disabled);
      }
      const payload=await pa.evaluate(()=>({ink:window.drawn.join(''),copy:Object.values(shareTexts()).join(' ')}));
      for(const text of Object.values(payload)){
        assert.equal(text.includes('阿杰'),named);
        assert.ok(!text.includes(evidence)&&!text.includes('私密顾虑'));
      }
      assert.ok(payload.ink.includes(await echoes.locator('q').textContent()));
    }
    await pa.locator('#share-img').screenshot({path:'/private/tmp/jbti-echo-public.png'});
    await pa.keyboard.press('Escape');
    await pa.locator('.result-actions').getByText('晒我的结果卡').click();
    await pa.locator('#share-mask.on').waitFor();
    assert.ok(!(await pa.evaluate(()=>shareTexts().sys)).includes('阿杰'));
    await pa.keyboard.press('Escape');
    await pb.getByRole('button',{name:'看我的上次结果'}).click();
    await pb.getByRole('button',{name:'把我的人格也告诉 TA'}).click();
    await pb.getByText('我的人格已送回').waitFor();
    await pa.getByRole('button', { name: '刷新回音', exact: true }).click();
    await pa.getByText(/后来 TA 测出了/).waitFor();
    await pa.reload(); await pa.locator('#resume-btn').click(); await pa.locator('#s-result.on').waitFor();
    await echoes.getByText(/阿杰觉得我像/).waitFor();
    await pb.goto(proof);
    await picks.first().click();
    await pb.getByText(/回音已送到/).waitFor();
    await pa.getByRole('button',{name:'刷新回音',exact:true}).click();
    await echoes.getByRole('button',{name:/晒这份默契/}).waitFor();
    assert.equal(await echoes.locator('article').count(),1);
    await pa.setViewportSize({ width: 1440, height: 1000 });
    await pa.screenshot({ path: '/private/tmp/jbti-result-desktop.png', fullPage: true });
    assert.equal(await pa.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    // An unavailable social backend must give a working legacy link and an honest limitation.
    await pa.locator('#duo-nick').fill('备用测试');
    await pa.route('**/social/create', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }));
    await pa.getByRole('button', { name: '查查我的 offer 对家 ↗', exact: true }).click();
    await pa.locator('#modal-note input').waitFor();
    assert.match(await pa.locator('#modal-note input').inputValue(), /duo=/);
    assert.match(await pa.locator('#modal-note').innerText(), /无法保存邀请/);
    await pa.keyboard.press('Escape');
    // Reports saved before report IDs existed still display their original wording and matching votes.
    await pa.evaluate(()=>{
      const saved=JSON.parse(localStorage.getItem('jbti_report_v2'));
      delete saved.reportId;saved.qv=2;
      localStorage.setItem('jbti_report_v2',JSON.stringify(saved));
      const rooms=JSON.parse(localStorage.getItem('jbti_rooms_v2'));
      for(const room of rooms)delete room.reportId;
      localStorage.setItem('jbti_rooms_v2',JSON.stringify(rooms));
    });
    await pa.reload();await pa.locator('#resume-btn').click();
    await echoes.getByRole('button',{name:/晒这份默契/}).waitFor();
    const oldQuote=await pa.locator('#receipt-answer').textContent();
    assert.ok(await pa.evaluate(text=>JBTIQuestions.forVersion(2).some((q,i)=>q.o[__JBTI__.S.ans[i]].t===text),oldQuote));
    assert.notEqual(oldQuote,evidence);
    // A sender whose invite API is unreachable can still send the result and get a reply in chat.
    await pa.locator('#duo-nick').fill('弱网测试');
    await pa.getByRole('button',{name:'问问朋友，我真这样吗？'}).click();
    await pa.getByRole('heading',{name:'把人格卡发给朋友'}).waitFor();
    const manualLink=await pa.getByLabel('邀请链接').inputValue();
    assert.deepEqual([...new URL(manualLink).searchParams.keys()].sort(),['card','src']);
    const hostType=await pa.locator('#p-name').textContent();
    const guest=await browser.newContext({viewport:{width:390,height:844}});
    const pg=await guest.newPage();
    await pg.route('**/social/**',r=>r.abort());
    await pg.goto(manualLink);
    await pg.locator('.friend-card').getByRole('heading',{name:hostType}).waitFor();
    const options=pg.locator('#invite-panel > .vote-options button');
    assert.equal(await options.count(),3);
    await options.nth(1).click();
    await pg.getByRole('button',{name:'复制评价，发给朋友'}).waitFor();
    assert.match(await pg.locator('#invite-panel [aria-live=polite]').innerText(),/我觉得你像/);
    await pg.locator('.friend-card').getByRole('button',{name:/我也测一个/}).click();
    await pg.locator('#s-question.on').waitFor();
    await guest.close();
    await pa.keyboard.press('Escape');
    // Malformed caches and expired invites are recoverable without a script crash.
    const pc = await b.newPage();
    await pc.addInitScript(() => localStorage.setItem('jbti_report_v2', '{"qv":2,"answers":[]}'));
    await pc.goto(base + '?invite=' + '0'.repeat(32));
    await pc.getByText('这份邀请暂时打不开').waitFor();
    assert.equal(await pc.locator('#start-btn').isEnabled(), true);
    assert.equal(await pc.locator('#resume-btn').isVisible(), false);
    await pa.setViewportSize({ width: 320, height: 740 });
    assert.equal(await pa.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    console.log('PASS: quiz, local insight, action placeholder, image, two-browser rivalry, persistence, friend reactions, 320/390/1440 layouts');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
