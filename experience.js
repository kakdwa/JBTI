/* V2 experience. Keeps the original quiz renderer and paper visual language. */
(() => {
  'use strict';
  const J=JBTICore, CACHE='jbti_report_v2', ROOMS='jbti_rooms_v2', ACTOR='jbti_actor_v2';
  const load=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
  const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
  const key=()=>crypto.randomUUID().replace(/-/g,'');
  let actor=load(ACTOR,null); if(!/^[a-f0-9]{32}$/.test(actor||'')){actor=key();save(ACTOR,actor)}
  let saved=load(CACHE,null), owned=load(ROOMS,[]);
  if(!Array.isArray(owned))owned=[];
  owned=owned.filter(r=>r&&/^[a-f0-9]{32}$/.test(r.id||'')&&/^[a-f0-9]{32}$/.test(r.ownerKey||'')&&Date.now()-r.created<30*86400000).slice(-12);
  const validSaved=r=>r&&JBTIQuestions.supportsVersion(r.qv)&&Number.isFinite(r.at)&&Date.now()-r.at>=0&&Date.now()-r.at<30*86400000&&J.validAnswers(r.answers)&&PERSONAS[r.persona]&&((r.card?.label==='还没想好'&&r.jb===null)||(Number.isFinite(r.jb)&&r.jb>=0&&r.jb<=99))&&typeof r.dream==='string'&&typeof r.km==='string'&&r.probe&&Array.isArray(r.probe.picked)&&r.probe.picked.every(x=>typeof x==='string')&&typeof r.probe.custom==='string';
  if(!validSaved(saved))saved=null;
  if(saved?.card?.label==='还没想好'){saved.jb=null;saved.km='';saved.sv=2}
  if(saved&&saved.sv!==2){saved.jb=J.fromLegacyScore(saved.jb);saved.km=J.distance(saved.jb);saved.sv=2;save(CACHE,saved)}
  let reportId=null;
  let report=null,route=null,restoring=false,submitting=false,invite=null,inviteAccepted=false,duoView=null,shareMode='personal';
  let reportEpoch=0,activeRoomPromise=null,modalReturn=null;
  const params=new URLSearchParams(location.search), inviteId=params.get('invite');
  let invalidInvite=false;
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  const btn=(text,fn,cls='text-action')=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
  function setModal(title,text,note='') {modalReturn=document.activeElement;$('modal-title').textContent=title;$('modal-desc').textContent=text;$('modal-note').textContent=note;$('modal-mask').classList.add('on');$('modal-mask').querySelector('button').focus()}
  const oldCloseModal=closeModal;
  closeModal=()=>{oldCloseModal();modalReturn?.focus?.()};

  // Anonymous event envelope: no answer text, raw dream, custom concerns or share tokens.
  const vid='v'+key().slice(0,12), queue=[];let seq=0;
  function track(ev,p={}) {
    if(!CONFIG.TRACKING||!API_ROOT)return;
    queue.push({seq:++seq,t:Math.round(performance.now()),ev,p});
    if(queue.length>=10)flush();
  }
  function flush(beacon=false) {
    if(!queue.length)return;
    const payload=JSON.stringify({sid:SID,vid,events:queue.splice(0,50)});
    if(beacon&&navigator.sendBeacon) {try{if(navigator.sendBeacon(API_ROOT+'/track',new Blob([payload],{type:'text/plain'})))return}catch{}}
    fetch(API_ROOT+'/track',{method:'POST',headers:{'Content-Type':'application/json'},body:payload,keepalive:beacon}).catch(()=>{});
  }
  setInterval(()=>flush(),5000);
  document.addEventListener('visibilitychange',()=>{track('vis',{s:document.hidden?'h':'v'});if(document.hidden)flush(true);else if(S.persona)refreshSocial(false)});
  window.addEventListener('pagehide',()=>{track('exit',{screen:document.querySelector('.screen.on')?.id||'',q:S.qi});flush(true)});
  window.addEventListener('error',()=>track('err',{m:'runtime_error'}));
  let ref='';try{ref=new URL(document.referrer).host}catch{}
  track('page_view',{src:S.src,ref,dev:innerWidth<768?'m':'d',ret:saved?1:0,duo:inviteId||DUO_PARTNER?1:0,qv:QV});

  // Put the verdict before the long character dossier. Keep evidence visible, details optional.
  const body=document.querySelector('.report-body'), roastEl=document.querySelector('.roast');
  body.insertBefore(roastEl,document.querySelector('.rarity'));
  const insight=node('section','insight-section');
  insight.innerHTML='<details class="report-details"><summary>展开答题证据</summary><ul class="answer-evidence" id="answer-evidence"></ul></details><h3>JB测试官认真说一句</h3><p class="insight-copy" id="insight-copy"></p><div class="reaction-options" id="report-feedback"></div><section class="next-step"><h3>今天先干这一件</h3><p id="action-step"></p><dl class="handoff-context" id="handoff-context"></dl><p id="action-description"></p><button class="cta blue" id="action-cta"></button><p class="status-note" id="action-status"></p><details class="other-actions"><summary>这次我更想先解决别的</summary><div class="action-list" id="action-list"></div></details></section>';
  roastEl.before($('undecided-distance'),body.querySelector('.score-block'));
  roastEl.after(insight);
  const adviceButton=btn('说真的，我找工作最容易卡在哪？',()=>{
    if(S.probe.framing){showAdvice();return}
    renderProbe();show('s-probe');
  },'cta ghost');
  const advice=node('section','advice');
  insight.append(adviceButton,advice);
  advice.append($('insight-copy').previousElementSibling,$('insight-copy'),insight.querySelector('.next-step'));
  function showAdvice(){
    advice.hidden=false;adviceButton.hidden=true;
    advice.scrollIntoView({block:'start'});
  }
  const details=node('details','report-details');details.append(node('summary','','展开人格判词与症状'));
  ['.verdict','.sym'].forEach(sel=>details.append(document.querySelector(sel)));
  body.append(details);
  document.querySelector('.rarity').after(document.querySelector('.axes'));
  body.querySelectorAll('hr.dashline').forEach(el=>el.remove());
  ['说中了','不太像我'].forEach((label,i)=>$('report-feedback').append(btn(label,()=>{
    track('report_feedback',{value:i?'miss':'hit'});$('report-feedback').replaceChildren(node('p','privacy-note',i?'收到。情境题只能提供线索，你可以选择更贴近当前需要的下一步。':'收到，JB测试官这次没白看答案。'));
  },'action-choice')));
  Object.entries(J.actions).forEach(([id,a])=>{
    const b=btn(a.name,()=>{route=id;renderAction();persist();track('action_select',{route:id})},'action-choice');b.dataset.route=id;$('action-list').append(b);
  });
  document.querySelector('#s-probe .cta-stack').append(node('p','privacy-note','提交后会匿名保存职业方向、所选顾虑与人格，用于改进推荐；AI 会分析这些信息和情境题答案。不要填写姓名、联系方式等身份信息。附加题可跳过。'));
  details.after(node('p','privacy-note','报告在当前浏览器保存 30 天。重新测试会清除这份本机报告；不会自动分享你的答案。'));
  const cards=globalThis.JBTICards;
  function cardArt(code){
    const image=node('img','card-art');
    image.src='./'+code+'.webp';image.alt='';image.loading='lazy';
    return image;
  }
  function previewPersona(code){
    track('gallery_open');
    setModal(PERSONAS[code].name+' · '+PERSONAS[code].en,cards[code][0]);
    $('modal-note').append(cardArt(code),btn('测测我是不是这款',()=>{closeModal();startTest()},'cta'));
  }
  for(const code of Object.keys(cards)){
    const persona=PERSONAS[code];
    const tile=persona.hidden?node('div','album-tile sealed'):btn('',()=>previewPersona(code),'album-tile');
    if(persona.hidden){
      const back=node('span','lock-art');
      back.setAttribute('aria-hidden','true');
      back.append(node('span','mystery-mark','?'));
      tile.append(back,node('b','','隐藏人格'));
    }else tile.append(cardArt(code),node('b','',persona.name));
    if(!persona.hidden)tile.append(node('i','tile-alias',persona.en),node('small','tile-code',code));
    $('persona-grid').append(tile);
  }
  $('stage-chips').addEventListener('click',e=>{if(e.target.classList.contains('chip'))track('stage_pick',{stage:e.target.textContent})});

  function renderAction() {
    const a=J.actions[route]||J.actions.match;
    $('action-step').textContent=a.step;$('action-description').textContent=a.description;$('action-cta').textContent=a.cta;
    $('action-cta').onclick=()=>openTool(route);
    const dl=$('handoff-context');dl.replaceChildren(node('dt','','你这次想找'),node('dd','',S.dream||'还没想好'));
    if(S.probe.picked.length){dl.append(node('dt','','你最在意'),node('dd','',S.probe.picked.join(' · ')))}
    $('action-status').textContent=validToolURL(route)?'在潜历继续。点击不会自动创建任务；请在潜历确认。':'潜历入口尚未接通。你仍可先按上面的建议行动。';
    document.querySelectorAll('.action-choice[data-route]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.route===route)));
  }
  function validToolURL(id) {try{const u=new URL(CONFIG.TOOL_LINKS[id]);return u.protocol==='https:'?u:null}catch{return null}}
  openTool=id=>{
    if(!J.actions[id])return;
    const u=validToolURL(id);track('tool_click',{tool:id,configured:u?1:0});
    if(!u){setModal(J.actions[id].name,'潜历的功能入口还没接通。现在可以先做这一步：'+J.actions[id].step,'此处不会创建盯盘、上传简历或生成职业计划。');return}
    u.searchParams.set('src','jbti');u.searchParams.set('jbti_action',id);
    if(CONFIG.HANDOFF_CONTEXT)u.searchParams.set('jbti_context',JSON.stringify({v:1,direction:S.dream,preferences:S.probe.picked,action:id}));
    flush(true);location.assign(u.href);
  };
  function renderReport() {
    $('roast-text').textContent=report.headline;
    $('roast-status').textContent=report.mode==='ai'?'AI 判词 · 答案为据':report.mode==='pending'?'本地判词已就位 · JB测试官还在斟酌':'本地判词 · 答案为据';
    $('insight-copy').textContent=report.insight;
    $('answer-evidence').replaceChildren(...report.evidence.map(e=>{const li=node('li');li.append(node('b','',`Q${e.q} · ${e.question}`),node('q','',e.answer));return li}));
    renderAction();
  }
  function persist() {
    if(!S.persona||!report)return;
    saved={sv:2,reportId,qv:S.qv,surveyId:S.srvId,at:Date.now(),answers:S.ans.slice(),dream:S.dream,card:S.card,persona:S.persona.code,jb:S.jb,km:S.km,probe:S.probe,report,route,ax:S.ax,d:S.d};
    const ok=save(CACHE,saved);$('resume-btn').hidden=!ok;
    if(!ok)$('action-status').textContent+=' 当前浏览器无法保存报告，关闭后可能丢失。';
  }
  runRoast=async()=>{
    const epoch=++reportEpoch;
    const base=J.analyze(S.ans,S.dream,S.qv);
    if(restoring&&saved?.report){const valid=J.validateAI({...saved.report,evidence:base.evidence.map(e=>e.q)},base);report={...base,...(valid||{}),mode:saved.report.mode==='ai'?'ai':'local'}}
    else report={...base,mode:API_ROOT?'pending':'local'};
    route=restoring&&J.actions[saved?.route]?saved.route:base.route;
    renderReport();persist();
    if(restoring||!API_ROOT){track('roast_done',{mode:report.mode});return}
    try{
      const res=await apiPost('/report',{qv:S.qv,answers:S.ans,dream:S.dream,picked:S.probe.picked,custom:S.probe.custom},11000);
      const valid=J.validateAI({...res,evidence:Array.isArray(res.evidence)?res.evidence.map(e=>e.q):[]},base);
      if(epoch!==reportEpoch)return;
      if(valid){report={...base,...valid,mode:res.mode==='ai'?'ai':'local'};AI_STATUS.roast=res.mode==='ai'?'DeepSeek在线 ✓':'本地证据报告'}
      else report={...base,mode:'local'};
    }catch{if(epoch!==reportEpoch)return;report={...base,mode:'local'};AI_STATUS.roast='本地证据报告'}
    renderReport();persist();track('roast_done',{mode:report.mode});
  };
  const resultCard=$('report-card');
  let openedSecret=false;
  function revealPersona(){
    const p=S.persona;
    resultCard.classList.toggle('secret-result',Boolean(p.hidden));
    resultCard.classList.remove('secret-opening');
    $('stamp-word').textContent=p.hidden?'隐藏款':'确诊';
    $('result-intro').textContent=p.hidden?'图鉴里的隐藏款，被你抽到了！':'经检测，你已确诊为';
    if(!p.hidden)return;
    const firstReveal=!restoring&&!openedSecret;
    openedSecret=true;
    if(firstReveal&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      resultCard.classList.add('secret-opening');
  }
  const sleeve=resultCard.querySelector('.mystery-sleeve');
  function finishOpening(event){
    if(event.animationName==='peel-right')resultCard.classList.remove('secret-opening');
  }
  sleeve.addEventListener('animationend',finishOpening);
  sleeve.addEventListener('animationcancel',finishOpening);
  // Prefer choices that directly illustrate the joke. Slot numbers are stable in v2 and v3.
  const personaClues={
    GMSI:[[3,0],[10,0],[10,2]], LPSI:[[7,2],[3,0],[5,1]],
    LMTO:[[5,3],[7,3],[1,0]], LMSO:[[3,1],[10,1],[11,3]],
    GMTI:[[4,2],[1,2]], GMSO:[[4,3],[11,0],[8,1]],
    GPSI:[[4,0],[8,0],[12,0]], GPTI:[[4,1],[6,2]],
    GMTO:[[12,1],[8,1],[4,2]], GPSO:[[7,0],[12,1],[2,2]],
    GPTO:[[12,3],[14,1],[9,1]], LMSI:[[7,1],[14,2],[9,0]],
    LMTI:[[14,0],[2,0],[9,0]], LPSO:[[8,2],[11,0],[4,3]],
    LPTI:[[14,2],[8,0],[12,4]], LPTO:[[8,3],[12,3],[10,3]]
  };
  function renderReceipt(){
    const code=S.persona.code,box=$('personal-receipt');
    box.hidden=!!S.persona.hidden;
    if(box.hidden)return;
    const bank=JBTIQuestions.forVersion(S.qv);
    const match=personaClues[code]?.find(([q,choice])=>S.ans[q-1]===choice);
    let index;
    if(match)index=match[0]-1;
    else{
      // When there is no direct joke match, quote the strongest axis-aligned choice.
      let best=-Infinity;
      bank.forEach((q,i)=>{
        const weights=q.o[S.ans[i]].a;
        const strength=Object.entries(weights).reduce((sum,[axis,v])=>sum+(code.includes(axis)?v:-v),0);
        if(strength>best){best=strength;index=i}
      });
    }
    const scenes=['凌晨赶作业','谈求职动力',S.qv===2?'约咖啡':'刷到前同事的朋友圈','家庭群催问','找梦中情岗','投递没回音','小组分工','谈上岸','在钱和热爱之间选','翻求职群','打开领英','印五年后的名片','准备投简历','想象十年后','选职业剧本'];
    $('receipt-label').textContent='第 '+(index+1)+' 题 · '+scenes[index]+'，你选了';
    $('receipt-answer').textContent=bank[index].o[S.ans[index]].t;
  }
  const jobNote=$('job-note');
  const jobAsides=[null,'这次潜历当群里那个先刷到的朋友。','你和岗位实行偶遇制。巧了，今天遇到一个。','先从收藏夹里出来一下，这份还赶得上。'];
  let jobRequest=0, activeJob=null, expiryTimer, seenJob='';
  const jobObserver=new IntersectionObserver(entries=>{
    if(activeJob && entries.some(entry=>entry.isIntersecting)){
      const key=reportId+':'+activeJob.id;
      if(key!==seenJob){track('sec_view',{sec:'opportunity'});seenJob=key}
      jobObserver.unobserve(jobNote);
    }
  },{threshold:.4});
  function hideJob(){
    clearTimeout(expiryTimer);jobObserver.unobserve(jobNote);
    jobNote.hidden=true;activeJob=null;
  }
  function validUntil(job){
    // The directory shows dates in China time and does not promise a closing hour.
    return Math.min(Date.parse(job.deadline+'T00:00:00+08:00'),Date.parse(job.checkedAt)+72*3600000);
  }
  function matchesJob(job,goal){
    if(!job || !/^[A-Za-z0-9_-]{1,80}$/.test(job.id||'') ||
      ![job.title,job.company,job.city,job.direction].every(v=>typeof v==='string'&&v.trim()) ||
      !(validUntil(job)>Date.now()) || Date.parse(job.checkedAt)>Date.now())return false;
    if(goal==='投行/咨询')return job.direction==='咨询'||job.title.includes('投行');
    if(goal===job.direction || (goal.length>=2 && job.title.toLowerCase().includes(goal)))return true;
    // Accept broad, explicit goals. A named employer, city or specialty must also match.
    if(goal==='软件开发' || goal==='程序员')return job.direction==='技术研发';
    if(goal==='四大')return ['毕马威','普华永道','德勤','安永'].some(name=>job.company.includes(name));
    return false;
  }
  async function renderJob(){
    const request=++jobRequest;
    hideJob();
    const aside=jobAsides[S.ans[4]], goal=S.dream?.trim().toLowerCase();
    if(!aside || !goal || goal==='还没想好')return;
    try{
      // Every visitor reads the same public file. Goals and answers stay in the browser.
      const response=await fetch('./opportunities.json',{cache:'no-cache',referrerPolicy:'no-referrer'});
      if(!response.ok)return;
      const jobs=await response.json();
      if(request!==jobRequest || !Array.isArray(jobs))return;
      const job=jobs.find(item=>matchesJob(item,goal));
      if(!job)return;
      activeJob=job;
      $('job-aside').textContent=aside;
      $('job-title').textContent=job.title;
      $('job-location').textContent=job.company+' · '+job.city+(job.education?' · '+job.education:'');
      const checked=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric'}).format(new Date(job.checkedAt));
      $('job-deadline').textContent=job.deadline+' 截止 · '+checked+'核对';
      jobNote.hidden=false;jobObserver.observe(jobNote);
      expiryTimer=setTimeout(hideJob,Math.max(0,validUntil(job)-Date.now()));
    }catch{ /* An unavailable directory must never interrupt a result or share. */ }
  }
  $('job-open').onclick=()=>{
    if(!activeJob || validUntil(activeJob)<=Date.now()){hideJob();toast('这份岗位需要重新核对了');return}
    track('tool_click',{tool:'opportunity',configured:1});flush(true);
    location.assign('https://deeptalent-web-c-alpha-test.nx1.applysquare.net/jobs/'+activeJob.id);
  };
  window.addEventListener('pageshow',event=>{if(event.persisted && $('s-result').classList.contains('on'))renderJob()});
  const oldShowResult=showResult;
  showResult=()=>{
    advice.hidden=!S.probe.framing;adviceButton.hidden=!advice.hidden;
    publicCardURL='';shareMode='personal';echoShare=null;resetCard();
    $('friend-verdict').hidden=true;echoSignature='';
    oldShowResult();
    renderJob();
    renderReceipt();
    revealPersona();
    $('p-tag').textContent=cards[S.persona.code][0];
    showProofPair();
    if(restoring)$('stage-ask').style.display='none';
    track('result_view',{persona:S.persona.code,jb:S.jb,hidden:S.persona.hidden?1:0,qv:S.qv,restored:restoring?1:0});
    if(surveyRequest)surveyRequest.then(id=>{if(id&&saved){saved.surveyId=id;save(CACHE,saved)}});
    refreshSocial(false);
    const sections={'roast-text':'roast','answer-evidence':'evidence','action-cta':'toolkit','duo-sec':'duo'};
    const seen=new Set();const obs=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting&&!seen.has(e.target.id)){seen.add(e.target.id);track('sec_view',{sec:sections[e.target.id]})}},{threshold:.4});
    ['roast-text','answer-evidence','action-cta','duo-sec'].forEach(id=>obs.observe($(id)));
  };
  function restoreReport() {
    if(!validSaved(saved)){toast('旧报告已过期，重新测一次吧');return}
    reportId=saved.reportId||legacyReportId(saved.persona);S.qv=saved.qv;restoring=true;S.ans=saved.answers.slice();S.dream=saved.dream;S.card=saved.card;
    S.persona={...PERSONAS[saved.persona],code:saved.persona};S.jb=saved.jb;S.km=saved.km;S.probe=saved.probe;S.srvId=saved.surveyId||0;tally();S.surveySent=true;
    showResult();restoring=false;
  }
  $('resume-btn').hidden=!saved;
  const oldStart=startTest;
  startTest=()=>{
    if(inviteId&&!invite&&!invalidInvite){toast('正在读取朋友的邀请，请稍候');return}
    if(invite?.kind==='duo'){inviteAccepted=true;track('invite_accept',{kind:'duo',id:invite.id})}
    reportId=key();openedSecret=false;S.qv=QV;restoring=false;surveyRequest=null;S.surveySent=false;S.srvId=0;reportEpoch++;report=null;route=null;oldStart();track('test_start');
  };
  let qAt=performance.now(),lastQ=-1;
  const oldRenderQ=renderQ,oldPick=pick,oldPrev=prevQ,oldNext=nextQ,oldDream=submitDream,oldProbe=renderProbe,oldSubmitProbe=submitProbe,oldCombo=runCombo;
  renderQ=()=>{const dir=S.qi<lastQ?'b':'f';oldRenderQ();qAt=performance.now();track('q_view',{q:S.qi,dir});lastQ=S.qi};
  pick=i=>{track('q_answer',{q:S.qi,opt:i,ms:Math.round(performance.now()-qAt),chg:S.ans[S.qi]!=null&&S.ans[S.qi]!==i?1:0});oldPick(i)};
  prevQ=()=>{if($('q-opts').dataset.busy==='1')return;track('q_back',{from_q:S.qi});oldPrev()};
  nextQ=()=>{if($('q-opts').dataset.busy==='1')return;const done=S.qi===QUESTIONS.length-1&&S.ans[S.qi]!=null;oldNext();if(done)track('quiz_done')};
  submitDream=()=>{if(!$('s-dream').classList.contains('on'))return;submitting=false;oldDream();track('dream_submit',{mode:$('dream-input').value.trim()?'typed':'empty',label:JOB_CARDS.includes(S.card)?S.card.label:'未归类'})};
  renderProbe=()=>{oldProbe();track('probe_view',{framing:S.probe.framing})};
  submitProbe=skip=>{if(submitting)return;submitting=true;track('probe_submit',{n:skip?0:S.probe.picked.length,custom:skip?0:$('probe-input').value.trim()?1:0,skip:skip?1:0,framing:S.probe.framing});oldSubmitProbe(skip);
    updateSurvey({probe:S.probe,dream:S.dream,label:S.card?.label,jb:S.jb});
    runRoast();showAdvice();
  };
  runCombo=()=>{if($('sel-mbti').value&&$('sel-star').value)track('combo_run');oldCombo()};
  restart=()=>{track('restart');flush(true);try{localStorage.removeItem(CACHE);localStorage.removeItem('jbti_duo_wait')}catch{}location.assign(location.pathname)};

  function myPublicProfile(nick) {
    const label=JOB_CARDS.find(c=>c.label===S.card?.label)?.label||'未归类';
    return J.publicProfile({sv:2,p:S.persona.code,n:nick||$('duo-nick').value.trim()||'神秘朋友',l:myLeans(),jb:S.jb,d:label});
  }
  function legacyReportId(code){return 'legacy-'+code}
  function belongsToReport(room){return (room.reportId||legacyReportId(room.profile?.p))===reportId}
  function persistRooms(){save(ROOMS,owned.slice(-12))}
  function roomLink(id,kind,code){
    const u=new URL(personalLink(kind));
    u.searchParams.set('invite',id);
    u.searchParams.set('card',code);
    return u.href;
  }
  function personalLink(src='qr'){const u=new URL(CONFIG.SHARE_URL||location.href);u.search='';u.hash='';u.searchParams.set('src',src);return u.href}
  function manualCardLink(code){
    const url=new URL(personalLink('card'));
    url.searchParams.set('card',code);
    return url.href;
  }
  async function ensureRoom(kind) {
    const profile=kind==='proof'?{p:S.persona.code,n:$('duo-nick').value.trim()||'朋友'}:myPublicProfile(),stamp=JSON.stringify({profile,headline:cards[S.persona.code][0]});
    const existing=owned.find(r=>r.kind===kind&&r.stamp===stamp&&(kind!=='proof'||belongsToReport(r)));
    if(existing)return existing;
    if(activeRoomPromise)return activeRoomPromise.then(()=>ensureRoom(kind));
    const room={id:key(),ownerKey:key(),reportId,kind,profile,headline:cards[S.persona.code][0],stamp,created:Date.now()};
    activeRoomPromise=(async()=>{
      await apiPost('/social/create',{id:room.id,ownerKey:room.ownerKey,kind,profile,headline:room.headline},10000);
      owned.push(room);persistRooms();$('social-status').hidden=false;refreshSocial(false);return room;
    })();
    try{return await activeRoomPromise}finally{activeRoomPromise=null}
  }
  async function offerInvite(kind) {
    if(!report)return;
    const control=document.activeElement;if(control?.tagName==='BUTTON')control.disabled=true;
    try{
      const room=await ensureRoom(kind),link=roomLink(room.id,kind,room.profile.p);
      const text=kind==='duo'?'我对我们的求职友谊产生了一点怀疑。查查你是不是我的 offer 对家：':'我是「'+S.persona.name+'」。'+room.headline+' 你觉得我真这样吗？';
      await showLinkShare(text,link,kind);
      track(kind==='duo'?'duo_invite':'share_open',kind==='duo'?{mode:'link'}:{plat:'proof'});
    }catch{
      // Link-only fallback still allows duo comparison; it cannot promise owner-side replies.
      if(kind==='duo'){
        const u=new URL(personalLink());u.searchParams.set('duo',duoEnc(myPublicProfile()));u.searchParams.set('src','duo');
        await showLinkShare('查查你是不是我的 offer 对家：',u.href,'duo','当前无法保存邀请。这个备用链接仍能出双人报告，请朋友把结果发回给你。');
      }else{
        await showLinkShare('我测出了「'+S.persona.name+'」。你觉得像我吗？',manualCardLink(S.persona.code),'manual','朋友打开就能看到你的人格卡，选一句评价发回微信。这个链接的评价不会自动出现在报告里。');
      }
    }finally{if(control?.tagName==='BUTTON')control.disabled=false}
  }
  async function showLinkShare(text,url,kind,note='') {
    // A fast request can preserve the original click's activation. Otherwise offer
    // a prepared share button, never claim a clipboard copy already happened.
    if(!note&&navigator.share&&navigator.userActivation?.isActive){
      try{await navigator.share({title:kind==='duo'?'JBTI · offer 对家调查':'JBTI · 你眼中的我',text,url});track('share_act',{act:'sys',plat:kind,ok:1});return}
      catch(e){if(e.name==='AbortError')return}
    }
    // Prepared link is visible even if clipboard/system sharing is unavailable.
    setModal(kind==='manual'?'把人格卡发给朋友':kind==='duo'?'调查邀请已准备好':'朋友验货邀请已准备好',text,note||(kind==='proof'?'朋友会看到你的人格和卡面判词。':'分享内容仅含判词、人格、职业大类与四轴倾向。不会展示原始答案或自由填写的顾虑。'));
    const noteEl=$('modal-note');
    const input=node('input');input.value=url;input.readOnly=true;input.setAttribute('aria-label','邀请链接');input.style.cssText='width:100%;padding:10px;margin:12px 0;font:13px var(--mono)';input.onclick=()=>input.select();noteEl.append(input);
    noteEl.append(btn('分享邀请 ↗',async()=>{
      if(navigator.share){try{await navigator.share({title:kind==='duo'?'JBTI · offer 对家调查':'JBTI · 你眼中的我',text,url});track('share_act',{act:'sys',plat:kind,ok:1});return}catch(e){if(e.name==='AbortError')return}}
      const ok=await copyText(text+'\n'+url);toast(ok?'邀请已复制，发给朋友就能打开':'请长按上方链接复制');track('share_act',{act:'copy',plat:kind,ok:ok?1:0});
    },'cta blue'));
    noteEl.append(btn('复制邀请',async()=>{const ok=await copyText(text+'\n'+url);toast(ok?'邀请已复制':'请长按上方链接复制');track('share_act',{act:'copy',plat:kind,ok:ok?1:0})}));
  }
  copyDuoLink=()=>offerInvite('duo');
  const inviteProof=()=>offerInvite('proof');
  sameDeviceDuo=()=>{if(!S.persona)return;track('duo_invite',{mode:'device'});const u=new URL(personalLink());u.searchParams.set('duo',duoEnc(myPublicProfile('刚才那位')));u.searchParams.set('fresh','1');u.searchParams.set('src','duo');flush(true);location.assign(u.href)};
  duoScore=J.rival;
  function renderPair(pt,me) {
    pt=J.publicProfile(pt);me=J.publicProfile(me);
    duoView={a:pt,b:me,result:J.rival(pt,me)};const r=duoView.result;
    $('duo-em-a').textContent=PERSONAS[pt.p].emoji;$('duo-nm-a').textContent=PERSONAS[pt.p].name;
    $('duo-who-a').textContent=pt.n||'朋友';$('duo-jb-a').textContent=pt.jb===null?'方向待定':JB_WORD+' '+pt.jb+'/100';
    $('duo-em-b').textContent=PERSONAS[me.p].emoji;$('duo-nm-b').textContent=PERSONAS[me.p].name;
    $('duo-jb-b').textContent=me.jb===null?'方向待定':JB_WORD+' '+me.jb+'/100';
    $('duo-card').querySelectorAll('.duo-side .who')[1].textContent=me.n||'接受调查的朋友';
    $('duo-score').textContent=r.score===null?'—':r.score;$('duo-score').nextElementSibling.hidden=r.score===null;
    $('duo-title').textContent=r.title;$('duo-subtitle').textContent=r.sub;
    $('duo-lines').replaceChildren(...r.lines.map(t=>node('p','duo-line',t)));
    $('duo-card-sub').textContent='娱乐关系判词，不代表真实竞争强度或录用概率。';
    $('duo-card').style.display='';$('share-duo').hidden=false;$('duo-invite-h').textContent='再查查下一个朋友';
    $('duo-ai').style.display='none';$('duo-ai-eyebrow').style.display='none';
    const pair=duoView;
    if(API_ROOT)apiPost('/rival',{a:pt,b:me},11000).then(j=>{
      if(duoView!==pair||!j.text)return;$('duo-ai').textContent=j.text;$('duo-ai').style.display='';$('duo-ai-eyebrow').style.display='';
    }).catch(()=>{});
    track('duo_view',{score:r.score??-1,title:r.title});
  }
  renderDuoSection=()=>{
    if(!DUO_PARTNER)return;
    const me=myPublicProfile();renderPair(J.publicProfile(DUO_PARTNER),me);
    if(invite?.kind==='duo'&&inviteAccepted){
      apiPost('/social/respond',{id:invite.id,actorKey:actor,profile:me}).then(()=>{
        $('duo-card-sub').textContent='报告已保存，朋友回到原页面也能看到。';
      }).catch(()=>{
        $('duo-card-sub').textContent='双人报告已生成，但回传失败。可以分享给朋友，或点这里重试。';
        $('duo-card-sub').append(btn('重试回传',()=>renderDuoSection()));
      });
    }
  };
  let echoShare=null,echoSignature='';
  const roomVotes=new Map();
  function replyView(reply){
    const {host,vote,nick,actual}=reply,same=host===vote;
    const article=node('article','echo-entry');
    article.append(node('small','echo-label','朋友眼中的我'),node('strong','',same
      ? '这回连'+nick+'都觉得我是「'+PERSONAS[host].name+'」。'
      : '我测出「'+PERSONAS[host].name+'」，'+nick+'觉得我像「'+PERSONAS[vote].name+'」。'),
      node('q','echo-quote',cards[vote][1]));
    if(actual&&PERSONAS[actual])article.append(node('p','reply-reveal','后来 TA 测出了「'+PERSONAS[actual].name+'」。'));
    const share=btn(same?'晒这份默契 ↗':'晒这条分歧 ↗',()=>{
      echoShare={host,vote,nick,name:'朋友',url:roomLink(reply.roomId,'proof',host)};
      $('echo-name-check').checked=false;
      shareMode='echo';resetCard();openShare('echo');
    });
    article.append(share);return article;
  }
  function renderEchoes(rooms){
    const replies=rooms.filter(r=>r.kind==='proof'&&belongsToReport(r)&&r.profile?.p===S.persona.code)
      .flatMap(r=>roomVotes.get(r.id)||[]);
    const box=$('friend-verdict'),signature=JSON.stringify(replies);
    if(signature===echoSignature)return;
    echoSignature=signature;
    const expanded=box.querySelector('details')?.open||false;
    box.replaceChildren();box.hidden=!replies.length;
    if(!replies.length)return;
    box.append(replyView(replies[0]));
    if(replies.length>1){
      const more=node('details');more.open=expanded;
      more.append(node('summary','','再看 '+(replies.length-1)+' 条回音'),...replies.slice(1).map(replyView));box.append(more);
    }
  }
  let checking=false;
  async function refreshSocial(manual=false) {
    if(checking||!owned.length||!S.persona||document.hidden)return;
    checking=true;$('social-status').hidden=false;const list=$('social-entries');
    const startedFor=reportId,rooms=owned.slice(-12).reverse();
    const results=await Promise.allSettled(rooms.map(async room=>({room,data:await apiPost('/social/status',{id:room.id,ownerKey:room.ownerKey})})));
    if(startedFor!==reportId){checking=false;refreshSocial(false);return}
    list.replaceChildren();let replies=0,failures=0;
    for(const r of results){
      if(r.status!=='fulfilled'){failures++;continue}
      const {room,data}=r.value;
      if(room.kind==='proof'){
        const votes=[];
        const legacy={accurate:0,kind:0,unfair:0};
        for(const entry of data.entries){
          if(entry.vote && PERSONAS[entry.vote]){
            if(belongsToReport(room)&&data.host.p===S.persona.code){
              votes.push({roomId:room.id,host:data.host.p,vote:entry.vote,nick:entry.nick||'朋友',actual:entry.actual||null});
              replies++;continue;
            }
            const reply=node('div','social-entry');
            reply.append(node('b','',(entry.nick||'朋友')+'觉得你像「'+PERSONAS[entry.vote].name+'」'),node('p','',cards[entry.vote][1]));
            if(entry.actual && PERSONAS[entry.actual])reply.append(node('p','reply-reveal','后来 TA 测出了「'+PERSONAS[entry.actual].name+'」。'));
            list.append(reply);replies++;
          }else if(Object.hasOwn(legacy,entry.reaction)){legacy[entry.reaction]++;replies++}
        }
        roomVotes.set(room.id,votes);
        if(Object.values(legacy).some(Boolean))list.append(node('p','social-entry',`朋友验货：太准了 ${legacy.accurate} · JB测试官太客气 ${legacy.kind} · 冤枉你了 ${legacy.unfair}`));
      }else for(const entry of data.entries){if(!entry.profile)continue;replies++;const p=node('div','social-entry',`${entry.profile.n} 已接受调查`);p.append(btn('查看双人判词',()=>{renderPair(data.host,entry.profile);$('duo-sec').scrollIntoView({block:'start',behavior:'smooth'})}));list.append(p)}
    }
    renderEchoes(rooms);
    if(replies&&!list.childElementCount)list.append(btn('查看卡上的朋友回音',()=>$('friend-verdict').scrollIntoView({block:'center'})));
    if(!replies)list.append(node('p','privacy-note',failures?'暂时连不上回音服务。报告还在，稍后可以重试。':'邀请已保存。朋友完成后，回到这里就能查看；无需重测。'));
    if(failures&&replies)list.append(node('p','privacy-note','部分邀请暂时没能刷新。'));
    checking=false;if(manual)toast(failures?'部分邀请暂时无法刷新':'回音已刷新');
  }
  setInterval(()=>{if($('s-result').classList.contains('on'))refreshSocial(false)},30000);
  async function initInvite() {
    const cardCode=params.get('card');
    if(!inviteId && Object.hasOwn(cards,cardCode)){
      const panel=$('invite-panel');panel.hidden=false;
      renderProofInvite(panel,{host:{p:cardCode},headline:cards[cardCode][0]});
      return;
    }
    if(!inviteId){if(DUO_PARTNER){$('start-btn').textContent='接受调查，测测我俩';$('duo-banner').textContent='你的朋友对你们的求职友谊产生了怀疑。';if(saved&&!params.has('fresh'))addSavedInviteButton();else if(params.has('fresh'))$('resume-btn').hidden=true;}return}
    const panel=$('invite-panel');panel.hidden=false;panel.replaceChildren();
    if(Object.hasOwn(cards,cardCode))panel.append(senderCard(cardCode,cards[cardCode][0]));
    panel.append(node('p','','正在拆开朋友的调查邀请…'));$('start-btn').disabled=true;
    try{
      const data=await apiPost('/social/read',{id:inviteId},10000);invite=data;panel.replaceChildren();track('invite_open',{kind:data.kind,id:data.id});
      // The owner can open their own link to inspect replies without responding to themselves.
      if(owned.some(r=>r.id===data.id)){
        panel.append(senderCard(data.host.p,data.headline),node('h3','','这是你发出的邀请'),node('p','','回到自己的报告，查看朋友的回音。'));
        if(saved)panel.append(btn('回到我的报告',restoreReport,'cta blue'));
        return;
      }
      if(data.kind==='duo'){
        panel.append(senderCard(data.host.p,data.headline),node('h3','',`${data.host.n} 对这段求职友谊产生了怀疑。`));
        DUO_PARTNER=data.host;$('start-btn').textContent='接受调查，测测我俩';
        panel.append(node('p','privacy-note','接受调查后，双方可看到人格、职业大类、四轴倾向与双人判词。不会展示原始答案或自由填写的顾虑。'));
        if(saved)addSavedInviteButton();
      }else{
        renderProofInvite(panel,data);
      }
    }catch{
      invalidInvite=true;panel.replaceChildren();
      if(Object.hasOwn(cards,cardCode)){
        renderProofInvite(panel,{host:{p:cardCode},headline:cards[cardCode][0]});
        panel.append(node('p','privacy-note','暂时读不到在线邀请。你可以把评价复制回聊天。'),btn('重试在线邀请',initInvite));
      }else{
        panel.append(node('h3','','这份邀请暂时打不开'),node('p','','可能已过期，或网络没有连上。可以重试，也可以直接测自己。'),btn('重新读取邀请',initInvite));
      }
    }
    finally{$('start-btn').disabled=false}
  }
  let currentVote;
  function readVote(){return currentVote||load('jbti_vote_'+inviteId,{})}
  function storeVote(update){
    currentVote={...readVote(),...update};
    save('jbti_vote_'+inviteId,currentVote);
  }
  function senderCard(code,headline){
    const hero=node('div','friend-card'),caption=node('div','');
    caption.append(node('small','','分享者的求职人格'),node('h3','',PERSONAS[code].name),node('i','tile-alias',PERSONAS[code].en),node('p','',headline));
    hero.append(cardArt(code),caption);
    return hero;
  }
  function renderProofInvite(panel,data){
    const hostCode=data.host.p;
    const manual=!data.id;
    const receipt=manual?{}:readVote();
    const hero=senderCard(hostCode,data.headline);
    const nick=node('input','duo-nick');nick.placeholder='留个昵称（选填）';nick.maxLength=8;nick.value=receipt.nick||'';nick.setAttribute('aria-label','你的昵称');
    const picks=node('div','vote-options'),more=node('details','other-actions'),others=node('div','vote-options');
    more.append(node('summary','','都不像？看看其他人格'),others);
    const message=node('div','privacy-note',manual?'选一句你认同的评价，复制后发回聊天。':receipt.vote?'你上次选了「'+PERSONAS[receipt.vote]?.name+'」。':'选一下，朋友就能看到你的回音。');
    message.setAttribute('aria-live','polite');
    function prepareReply(code){
      const text='我觉得你像「'+PERSONAS[code].name+'」。'+cards[code][1];
      message.replaceChildren(node('p','',text),btn('复制评价，发给朋友',async()=>{
        toast(await copyText(text)?'评价已复制，回聊天粘贴就好':'请长按上面的评价复制');
      }));
    }
    const selected=[hostCode,...cards[hostCode].slice(2)];
    for(const code of [...selected,...Object.keys(cards).filter(c=>!PERSONAS[c].hidden&&!selected.includes(c))]){
      const button=btn('',async()=>{
        const buttons=panel.querySelectorAll('.vote-options button');
        if(manual){
          buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
          prepareReply(code);
          message.scrollIntoView({block:'nearest'});
          return;
        }
        buttons.forEach(b=>b.disabled=true);
        try{
          const name=nick.value.trim();
          await apiPost('/social/respond',{id:data.id,actorKey:actor,vote:code,nick:name});
          storeVote({vote:code,nick:name});
          buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
          message.textContent='回音已送到！你选了「'+PERSONAS[code].name+'」。';
          track('proof_react',{reaction:code});
        }catch{prepareReply(code);message.prepend(node('p','','回音暂时没送到，也可以直接发回聊天。'));message.scrollIntoView({block:'nearest'})}finally{buttons.forEach(b=>b.disabled=false)}
      },'vote-option');
      button.dataset.vote=code;button.setAttribute('aria-pressed',String(receipt.vote===code));
      button.append(node('b','',PERSONAS[code].name),node('span','',cards[code][1]));
      (selected.includes(code)?picks:others).append(button);
    }
    const play=btn('我也测一个 ↗',startTest,'text-action');
    hero.lastElementChild.append(play);
    panel.append(hero,node('h3','','按你对我的了解，哪个更像我？'));
    if(!manual)panel.append(nick);
    panel.append(picks,more,message);
    if(saved)panel.append(btn('看我的上次结果',restoreReport));
    $('start-btn').textContent='我也测一个 ↗';
  }
  function showProofPair(){
    const box=$('proof-pair');box.replaceChildren();box.hidden=true;
    if(invite?.kind!=='proof'||owned.some(r=>r.id===inviteId))return;
    const receipt=readVote();
    box.hidden=false;
    box.append(node('strong','','TA 是「'+PERSONAS[invite.host.p].name+'」，我是「'+S.persona.name+'」。'));
    if(!receipt.vote){box.append(btn('也给朋友评一句',()=>{show('s-landing');$('invite-panel').scrollIntoView()}));return}
    box.append(node('p','','我眼里的 TA 是「'+PERSONAS[receipt.vote].name+'」。'));
    const send=btn(receipt.actual===S.persona.code?'我的人格已送回':'把我的人格也告诉 TA',async()=>{
      send.disabled=true;
      try{
        await apiPost('/social/respond',{id:inviteId,actorKey:actor,actual:S.persona.code});
        storeVote({actual:S.persona.code});send.textContent='我的人格已送回';
      }catch{send.disabled=false;send.textContent='没送到，点此重试'}
    });
    send.disabled=receipt.actual===S.persona.code;box.append(send);
  }
  function addSavedInviteButton() {
    const panel=$('invite-panel');panel.hidden=false;
    const b=btn('用上次结果直接接受调查',()=>{inviteAccepted=true;track('invite_accept',{kind:'duo',id:invite?.id||'legacy'});restoreReport()},'cta blue');panel.append(b);
    $('resume-btn').hidden=true;
  }

  // Images are prebuilt with the current headline. No raw job/concern text is printed.
  function resetCard(){cardGeneration++;shareState.promise=null;if(shareState.url)URL.revokeObjectURL(shareState.url);shareState.url=null;shareState.blob=null}
  let cardGeneration=0, publicCardURL='';
  function portraitForCard(code){
    return new Promise(resolve=>{
      const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src='./'+code+'.webp';
    });
  }
  buildCard=()=>{
    if(shareState.promise)return shareState.promise;
    const generation=++cardGeneration,mode=shareMode,pair=duoView,echo=echoShare;
    shareState.promise=(async()=>{
      const cv=document.createElement('canvas');cv.width=1500;cv.height=2000;const c=cv.getContext('2d');c.scale(2,2);
      const W=750,H=1000;
      c.fillStyle='#faf4e4';c.fillRect(0,0,W,H);
      c.strokeStyle='#342e25';c.lineWidth=1.5;c.strokeRect(23,22,W-46,H-44);
      const font=(size,weight=800)=>c.font=`${weight} ${size}px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif`;
      const wrap=(t,x,y,width,size,max=5)=>{font(size);const lines=_wrap(c,t,width,max);lines.forEach((l,i)=>c.fillText(l,x,y+i*size*1.5));return y+lines.length*size*1.5};
      font(28,900);c.fillStyle='#d93226';c.fillText('JB',44,62);const jbWidth=c.measureText('JB').width;
      c.fillStyle='#201f23';c.fillText('TI™  /  潜历出品',44+jbWidth,62);font(15,600);c.fillText('仅供娱乐 · 别拿这张卡当录用通知',44,93);
      c.fillStyle='#FFE94A';c.fillRect(40,122,670,65);c.fillStyle='#26221B';font(30);c.fillText(mode==='echo'?'朋友眼中的我':mode==='duo'?'offer 对家调查 · 已结案':'求职人格调查 · 本人供认',58,165);
      let y;
      if(mode==='echo'){
        const same=echo.host===echo.vote;
        const [mine,theirs]=await Promise.all([portraitForCard(echo.host),portraitForCard(echo.vote)]);
        for(const [img,top] of [[mine,211],[theirs,367]]){
          if(!img)continue;
          c.fillStyle='#d3c3a2';c.fillRect(552,top+4,127,127);
          c.fillStyle='#fffdf2';c.fillRect(548,top,127,127);c.drawImage(img,553,top+5,117,117);
        }
        c.fillStyle='#26221b';font(22);c.fillText('我测出来是',52,251);
        c.fillStyle='#233e9d';wrap(PERSONAS[echo.host].name,50,317,480,49,1);
        c.fillStyle='#26221b';font(22);c.fillText(echo.name+(same?'也认定我是':'觉得我更像'),52,402);
        c.fillStyle='#b83021';wrap(PERSONAS[echo.vote].name,50,468,480,49,1);
        c.fillStyle='#26221b';wrap('“'+cards[echo.vote][1]+'”',52,567,640,31,3);
        font(21);c.fillText(same?'这份默契，算是盖章了。':'熟人来评评理，到底哪款更像我？',52,708);
      }else if(mode==='duo'&&pair){
        font(25);c.fillText(PERSONAS[pair.a.p].name,48,246);c.fillText('×',357,246);c.fillText(PERSONAS[pair.b.p].name,405,246);
        c.fillStyle='#E5382E';y=wrap(pair.result.title,48,326,650,42,2);c.fillStyle='#26221B';y=wrap(pair.result.sub,48,y+35,650,28,4);
        font(17,600);c.fillText('依据职业方向与做事风格；不代表录用概率。',48,y+25);
        y=wrap(pair.result.shareline,48,650,650,26,2);
      }else{
        const p=S.persona;
        c.fillStyle='#233e9d';c.fillRect(40,208,670,230);
        c.save();c.translate(161,322);c.rotate(-.065);
        c.fillStyle='#151e4e';c.fillRect(-91,-91,196,196);
        c.fillStyle='#fff7de';c.fillRect(-98,-98,196,196);
        const im=await portraitForCard(p.code);
        if(im)c.drawImage(im,-91,-91,182,182);else{font(76);c.fillText(p.emoji,-48,30)}
        c.restore();
        c.fillStyle='#ffdb53';font(18);c.fillText(p.en+'  /  '+(p.hidden?'隐藏款':p.code),287,252);
        c.fillStyle='#fff9e8';wrap(p.name,284,308,408,40,2);
        font(20);c.fillText(S.jb===null?'理想工作待定':`${JB_WORD} ${S.jb}/100`,287,376);
        font(16,600);c.fillText(S.jb===null?'先领人格卡，想好岗位再看分。':'分越高，求职方式越贴近目标。',287,404);
        c.fillStyle='#201f23';
        y=wrap(cards[p.code][0],48,480,650,37,4);font(21,600);c.fillText('熟人来评评理，我真这样吗？',48,700);
      }
      c.save();c.strokeStyle='#8c7860';c.setLineDash([8,6]);c.beginPath();c.moveTo(25,753);c.lineTo(725,753);c.stroke();c.restore();
      const link=shareLink(mode,echo),qr=qrMake(link);if(qr){const size=152,m=size/(qr.size+8),x=48,y=785;c.fillStyle='#fff';c.fillRect(x,y,size,size);c.fillStyle='#26221B';for(let r=0;r<qr.size;r++)for(let q=0;q<qr.size;q++)if(qr.get(q,r))c.fillRect(x+(q+4)*m,y+(r+4)*m,m+.2,m+.2)}
      c.fillStyle='#26221B';font(27);c.fillText('轮到你了。',230,834);font(19,600);c.fillText('15 道题 · 不用注册',230,873);c.fillText((mode==='echo'||mode==='personal'&&publicCardURL)?'扫码评评我，也测测你自己':'扫码测自己，再查查谁是你的对家',230,907);
      const blob=await new Promise(resolve=>cv.toBlob(resolve,'image/png'));if(!blob)throw Error('image failed');
      if(generation!==cardGeneration)return;shareState.blob=blob;shareState.url=URL.createObjectURL(blob);
    })().catch(e=>{if(generation===cardGeneration)shareState.promise=null;throw e});return shareState.promise;
  };
  function shareLink(mode=shareMode,echo=echoShare){
    if(mode==='echo')return echo.url;
    return (mode==='personal' && publicCardURL) || manualCardLink(S.persona.code);
  }
  shareTexts=()=>{
    if(shareMode==='echo'){
      const {host,vote,name,url}=echoShare;
      const line='我测出来是「'+PERSONAS[host].name+'」，'+name+(host===vote?'也选了':'选的却是')+'「'+PERSONAS[vote].name+'」。'+cards[vote][1];
      return {xhs:line,dy:line,wx:line+' '+url,sys:line+' '+url};
    }
    const pair=shareMode==='duo'&&duoView;
    const line=pair?pair.result.shareline:cards[S.persona.code][0];
    const title=pair?'我俩的 offer 对家调查':'我的求职人格是「'+S.persona.name+' · '+S.persona.en+'」';
    return {xhs:title+'。'+line+' 你们都测到哪一款？',wx:title+'。'+line+' 你觉得像我吗？ '+shareLink(),
      dy:title+'。先猜猜你是哪种，再来揭晓。 '+line,sys:title+'。'+line+' '+shareLink()};
  };
  let sheetRequest=0;
  openShare=async k=>{
    const request=++sheetRequest;
    if(k!==shareMode&&shareMode!=='personal'){shareMode='personal';resetCard()}
    track('share_open',{plat:k||'main'});
    if(shareMode==='personal'&&!publicCardURL){
      try{
        const room=await ensureRoom('proof');
        if(request!==sheetRequest)return;
        publicCardURL=roomLink(room.id,'proof',room.profile.p);resetCard();
      }catch{
        if(request!==sheetRequest)return;
        publicCardURL=manualCardLink(S.persona.code);resetCard();
      }
    }
    if(request!==sheetRequest)return;
    $('echo-name-choice').hidden=shareMode!=='echo'||echoShare.nick==='朋友';
    if(shareMode==='echo')$('echo-name-label').textContent='在卡上显示朋友昵称「'+echoShare.nick+'」';
    const tips={wx:'微信 · 长按存图发朋友圈，或复制邀请发给朋友。',xhs:'小红书 · 保存竖版卡片，发笔记时选图，可单独复制配文。',dy:'抖音 · 保存卡片，在发布页选图片或用作录屏封面。'};
    document.querySelector('.share-tip').textContent=tips[k]||'长按存图，或选择系统分享。';
    for(const b of document.querySelectorAll('#share-mask [data-copy]'))b.textContent={wx:'复制微信邀请',xhs:'复制小红书配文',dy:'复制抖音配文'}[b.dataset.copy];
    if(k==='sys'&&shareState.blob&&navigator.share){sysShare();return}
    try{
      await buildCard();if(request!==sheetRequest)return;
      if(!shareState.url)await buildCard();
      if(request!==sheetRequest)return;
      const img=$('share-img'),sheet=$('share-mask');
      img.src=shareState.url;await img.decode();
      if(request!==sheetRequest)return;
      if(!sheet.classList.contains('on'))modalReturn=document.activeElement;
      sheet.classList.add('on');sheet.scrollTop=0;
      (shareMode==='echo'&&!$('echo-name-choice').hidden?$('echo-name-check'):sheet.querySelector('button')).focus({preventScroll:true});
    }catch{
      if(request!==sheetRequest)return;
      toast('图片暂时没生成，先复制链接也能分享。');
      await showLinkShare(shareMode==='echo'?shareTexts().xhs:cards[S.persona.code][0],shareLink(),shareMode==='echo'||publicCardURL?'proof':'personal');
    }
  };
  $('echo-name-check').onchange=async event=>{
    if(shareMode!=='echo')return;
    const check=event.target,img=$('share-img'),sheet=$('share-mask');
    const buttons=sheet.querySelectorAll('.share-actions button,.share-plats button');
    // Hide the previous image immediately, including during long-press save on a phone.
    img.style.visibility='hidden';check.disabled=true;buttons.forEach(b=>b.disabled=true);
    echoShare={...echoShare,name:check.checked?echoShare.nick:'朋友'};
    const request=echoShare;
    resetCard();
    try{
      await buildCard();
      if(echoShare!==request||shareMode!=='echo')return;
      img.src=shareState.url;await img.decode();
    }catch{
      if(echoShare===request){closeShare();toast('图片生成失败，请重新打开这条回音。')}
    }finally{
      img.style.visibility='';check.disabled=false;buttons.forEach(b=>b.disabled=false);
    }
  };
  function sharePersonal(){if(!S.persona)return;if(shareMode!=='personal'){shareMode='personal';resetCard()}openShare()}
  function shareDuo(){if(!duoView)return;if(shareMode!=='duo'){shareMode='duo';resetCard()}openShare('duo')}
  const oldSave=saveCard;
  sysShare=async()=>{
    if(!shareState.blob){await openShare(shareMode);return}
    const file=new File([shareState.blob],'jbti.png',{type:'image/png'}),text=shareTexts().sys;
    if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'JBTI',text});track('share_act',{act:'sys',plat:shareMode,ok:1});return}catch(e){if(e.name==='AbortError')return}}
    if(navigator.share){try{await navigator.share({title:'JBTI',text,url:shareLink()});track('share_act',{act:'sys',plat:shareMode,ok:1});return}catch(e){if(e.name==='AbortError')return}}
    await openShare(shareMode);toast('长按图片保存，或复制文案发给朋友。');
  };
  copyFor=async k=>{const ok=await copyText(shareTexts()[k]||shareTexts().sys);track('share_act',{act:'copy',plat:k,ok:ok?1:0});toast(ok?({wx:'邀请已复制，粘贴到微信发给朋友',xhs:'配文已复制，保存卡片后可发小红书笔记',dy:'配文已复制，保存卡片后可发抖音图文'}[k]||'文案已复制'):'复制没成功，可以长按图片保存')};
  saveCard=()=>{if(!shareState.url)return;oldSave();track('share_act',{act:'save',plat:shareMode,ok:1})};
  closeShare=()=>{
    sheetRequest++;
    $('share-mask').classList.remove('on');
    if(shareMode==='echo'){echoShare=null;shareMode='personal';resetCard()}
    modalReturn?.focus?.();
  };
  document.addEventListener('keydown',e=>{
    const modal=$('share-mask').classList.contains('on')?$('share-mask'):$('modal-mask').classList.contains('on')?$('modal-mask'):null;
    if(!modal)return;
    if(e.key==='Escape'){e.preventDefault();modal.id==='share-mask'?closeShare():closeModal()}
    if(e.key==='Tab'){const items=[...modal.querySelectorAll('button,input,a[href]')].filter(x=>!x.disabled&&!x.hidden),first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}
  });
  Object.assign(window,{restoreReport,sharePersonal,shareDuo,inviteProof,refreshSocial});
  Object.assign(window.__JBTI__,{core:J,restoreReport,duoScore:J.rival,getReport:()=>report,getOwned:()=>owned});
  initInvite();
})();
