/* Pure shared rules. No requests, browser state or model-generated scoring. */
(() => {
  const {questions: questions, version} = globalThis.JBTIQuestions;
  const actions = Object.freeze({
    radar: {name:'24/7 岗位盯盘', cta:'替我盯着这种工作', description:'按你的偏好和意向持续关注岗位。你负责过日子，潜历负责盯机会。', step:'先写清一个岗位方向和两条必选条件，让搜岗位有固定标准。'},
    match: {name:'岗位检索 · AI 匹配度', cta:'看看哪些岗位值得我投', description:'把岗位要求与你的经历具体对照，帮助你决定先投哪一个。匹配度不代表录用概率。', step:'挑一个真实岗位，把最重要的三条要求与你能举出的经历放在一起看。'},
    odyssey: {name:'奥德赛计划', cta:'展开我的三种职业剧本', description:'正片 expected、平行宇宙 alternative、脑洞版 wildcard。把不同的可能性展开，再决定下一步。', step:'写下现在想走的路、一条可替代的路，以及一个想试却还没试的方向。'},
    resume: {name:'简历生成 · JD 定制与检测', cta:'拿一个 JD，改对这份简历', description:'围绕真实岗位组织经历，生成、定制或检查简历，给这次修改一个明确目标。', step:'选一个 JD，找出最重要的三项要求，每项写一条真实经历；缺少的证据单独记下来。'}
  });
  function validAnswers(ans) {
    return Array.isArray(ans) && ans.length===questions.length && ans.every((v,i)=>Number.isInteger(v)&&v>=0&&v<questions[i].o.length);
  }
  // Each anchor has a directional answer in every slot: deadline, motivation, reaching out, and career path.
  const personaAxes = [['G','L',0], ['M','P',1], ['S','T',2], ['I','O',7]];
  function scorePersona(answers, qv=version) {
    const bank=globalThis.JBTIQuestions.forVersion(qv);
    const ax={G:0,L:0,M:0,P:0,S:0,T:0,I:0,O:0};
    let d=0;
    answers.forEach((choice,i)=>{
      const option=bank[i].o[choice];
      for(const [letter,weight] of Object.entries(option.a)) ax[letter]+=weight;
      d+=option.d;
    });
    const tieQuestions=[];
    const letters=personaAxes.map(([left,right,anchor],i)=>{
      if(ax[left]!==ax[right]) return ax[left]>ax[right]?left:right;
      if(qv<4) return left;
      tieQuestions[i]=anchor+1;
      return bank[anchor].o[answers[anchor]].a[left]?left:right;
    });
    let code=letters.join('');
    if(qv<4){
      if(d>=15) code='X_SAT';
      else if(d<=0) code='X_DIM';
    }else if(d>=14){
      code='X_SAT';
    }else if(d<=8 && answers[4]===3 && answers[5]===2 && answers[12]===2){
      // Bookmarks the job, pauses applications to polish, and is still editing at the deadline.
      code='X_DIM';
    }
    return {ax,d,letters,tieQuestions,code};
  }
  function analyze(ans, dream='', qv=version) {
    const questions=globalThis.JBTIQuestions.forVersion(qv);
    if(!validAnswers(ans)) throw new Error('invalid answers');
    let route, refs, headline, insight;
    if([1,2].includes(ans[14]) || /^(还没想好|没想好|不知道|迷茫|随便|没有)$/.test(dream.trim())) {
      route='odyssey'; refs=[14,7];
      headline=ans[14]===2?'现实里的你在等回复，平行宇宙的你已经想换片场了。':'你的人生开了好几个标签页，先别急着全部关闭。';
      insight='从你的选择看，你愿意看看当前路径以外的可能。探索可以先从小实验开始：比较不同路径会用到哪些已有经历，再选一个可以验证的下一步。暂时不确定方向，并不等于没有方向。';
    } else if([0,2,3].includes(ans[12]) || ans[5]===2) {
      route='resume'; refs=[12,5];
      if(ans[12]===2 || ans[5]===2) {
        headline='你的简历已经通过了所有审核，除了你自己的。';
        insight='你在情境题里选择了继续修改。准备工作可能缺少一个结束条件：如果没有拿真实 JD 核对，越改越安心，却不一定更接近岗位要求。先明确哪些证据已经够用，再决定投递时间。';
      } else if(ans[12]===3) {
        headline='经历明明是正片，写进简历突然变成了流水账。';
        insight='你选择了“有经历，但不知道怎么写”。这更像是表达与组织的问题，不能据此判断能力不足。先挑一个与目标岗位有关的任务，写清你做了什么、怎样做、产生了什么可验证的结果。';
      } else {
        headline='你的简历实行全国统一配送，岗位还在等私人订制。';
        insight='你选择用同一份简历投不同岗位。经历可以相同，岗位最在意的证据却可能不同。先对照 JD 调整重点和顺序，往往比给所有经历都加形容词更有用。';
      }
    } else if(ans[4]!==0) {
      route='radar'; refs=[4,12]; headline='你和理想工作实行偶遇制，截止日期可没答应等你。';
      insight='你在题里选择了不固定的找机会方式，同时愿意针对岗位准备简历。精力可能更多花在发现机会之后。把方向和必选条件整理好、持续关注，可以减少每次临时从头翻找。';
    } else {
      route='match'; refs=[4,12]; headline='搜索挺勤，简历也肯改。下一关：别给每个岗位同等待遇。';
      insight='你的搜索与简历准备已经有自己的方法。这些选择没有明显冲突，下一步可以把精力放在优先级：哪些要求已有经历支撑，哪些还缺证据，先挑值得认真准备的岗位。';
    }
    const evidence=refs.map(i=>({q:i+1,question:questions[i].t,answer:questions[i].o[ans[i]].t}));
    return {route,headline,insight,evidence,step:actions[route].step};
  }
  function validateAI(value, report) {
    if(!value || typeof value!=='object') return null;
    const text=(key,min,max)=>typeof value[key]==='string'&&value[key].trim().length>=min&&value[key].trim().length<=max;
    if(!text('headline',5,65)||!text('insight',25,260)) return null;
    if(!Array.isArray(value.evidence)||value.evidence.length!==report.evidence.length ||
       !report.evidence.every(e=>value.evidence.includes(e.q))) return null;
    return {headline:value.headline.trim(),insight:value.insight.trim()};
  }
  // v1 stored absurdity; v2 stores closeness. Keep old reports and invitations readable.
  const fromLegacyScore=value=>Math.max(1,Math.min(99,100-Math.round(value)));
  function distance(jb) {
    const km=Math.pow((100-jb)/100,1.6)*10;
    return km<1?Math.round(km*1000)+' 米':km.toFixed(1)+' 公里';
  }
  const personaPattern=/^(?:[GL][MP][ST][IO]|X_SAT|X_DIM)$/;
  function publicProfile(p) {
    if(!p||!personaPattern.test(p.p)||!Array.isArray(p.l)||p.l.length!==4 || !p.l.every(Number.isFinite)||!(Number.isFinite(p.jb)||(p.jb===null&&p.d==='还没想好'))) return null;
    return {v:version,sv:2,p:p.p,n:String(p.n||'神秘朋友').slice(0,8),jb:p.jb===null?null:p.sv===2?Math.max(0,Math.min(99,Math.round(p.jb))):fromLegacyScore(p.jb),
      d:String(p.d||'').slice(0,20),l:p.l.map(x=>Math.max(-10,Math.min(10,Math.round(x))))};
  }
  function rival(A,B) {
    A=publicProfile(A); B=publicProfile(B);
    if(!A||!B) throw new Error('invalid profile');
    const known=p=>p.d && !['还没想好','不上班','未归类'].includes(p.d);
    const sameDream=!!(known(A)&&known(B)&&A.d===B.d);
    const knownBoth=!!(known(A)&&known(B));
    const similarity=[0,1,3].reduce((s,i)=>s+(1-Math.abs(A.l[i]-B.l[i])/20),0)/3;
    const comp=Math.abs(A.l[2]-B.l[2])/20;
    // This is an entertainment relationship, never hiring odds or measured competition.
    const score=knownBoth?Math.round((sameDream?60:8)+similarity*25+(1-Math.abs(A.jb-B.jb)/100)*10):null;
    let title,sub;
    if(!knownBoth) {title='关系待定，先报志愿';sub='至少一位的职业方向还没归类，JB测试官不凭空安排对家。';}
    else if(sameDream&&similarity>=.65) {title='头号 offer 对家';sub='目标一致，节奏也像。唯一没商量好：offer上写谁的名字。';}
    else if(sameDream) {title='表面搭子，暗中较劲';sub='走法不太一样，终点倒是同一个。资料可以共享，面试各凭本事。';}
    else if(comp>=.5) {title='互相捞人的交情';sub='一个愿意开口，一个偏爱独立研究。可以交换线索，分工记得先商量。';}
    else {title='各卷各的，友谊长存';sub='目前盯着不同方向，交换情报大可以坦荡一点。';}
    const lines=[sameDream?`你们都填了「${A.d}」方向；同类方向不等于一定竞争同一个岗位。`:knownBoth?`目前方向分别是「${A.d}」和「${B.d}」，暂未撞赛道。`:'方向尚不明确，先聊清楚想去哪里，再谈竞争。',
      Math.abs(A.l[0]-B.l[0])>=10?'推进节奏反差明显：约好各自的时间表，比互相催更省心。':'推进节奏比较接近：可以约一个共同检查进度的时间。',
      comp>=.5?'社交倾向互补：一个找人聊，一个查资料，谁做哪件先自愿认领。':'社交倾向接近：可以交换信息源，别只互相转发同一条招聘。'];
    return {score,title,sub,lines,sameDream,diffText:lines[1],shareline:sameDream?'查清楚了，我们这段友谊存在岗位竞争。':'查清楚了，我们的求职友谊暂时安全。'};
  }
  globalThis.JBTICore=Object.freeze({version,fromLegacyScore,distance,actions,validAnswers,scorePersona,analyze,validateAI,publicProfile,rival});
})();
