// 小游戏好友排行冒烟测试：浏览器假微信环境（mini-preview/，8 个假好友）里打开标题页排行、翻页、
// 打一局无尽（直接把分数设成 70 再摔），看失败面板的「好友排行」按钮和自己的名次。先跑 python3 tools/build_mini.py。
// usage: node tools/test-mini-rank.js <截图前缀>
const {chromium}=require('playwright');const path=require('path');
const pre=process.argv[2]||'rank';
(async()=>{const b=await chromium.launch();
 const p=await(await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 await p.goto('file://'+path.resolve(__dirname,'../mini-preview/index.html'));await p.waitForTimeout(3500);
 const tap=async id=>{const ok=await p.evaluate(id=>__mini.tap(id),id);if(!ok)errs.push('no button '+id);await p.waitForTimeout(700)};
 await p.evaluate(()=>__mini.goTitle());await p.waitForTimeout(900);await p.screenshot({path:pre+'-1-title.png'});
 await tap('tRank');await p.screenshot({path:pre+'-2-board.png'});
 await tap('rkNext');await p.screenshot({path:pre+'-3-page2.png'});
 await tap('rkBack');
 await p.evaluate(()=>{__mini.startEndless()});await p.waitForTimeout(800);
 await p.evaluate(()=>{__mini.GS.s.score=70;__mini.die('fell')});await p.waitForTimeout(4500);await p.screenshot({path:pre+'-4-fail.png'});
 await tap('fRank');await p.screenshot({path:pre+'-5-board-me.png'});
 console.log('saved best:',await p.evaluate(()=>localStorage.getItem('mini_pp_rkSent')));
 await tap('rkBack');await p.screenshot({path:pre+'-6-back.png'}); // should be the fail panel again
 console.log(errs.length?errs.join('\n'):'no page errors');await b.close()})();
