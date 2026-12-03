// 小游戏版冒烟测试：在浏览器假微信环境（mini-preview/）里启动 game.js，过启动画面、开始游戏、跳几下，
// 打印页面报错并截图。先跑 python3 tools/build_mini.py。
// usage: node tools/test-mini-preview.js <截图前缀> [game.js 路径，默认 mini-preview/game.js]
// 换 game.js 时会复制到临时目录，配上 mini/preview.html 再打开（用来对比别的工程里的 game.js）。
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),os=require('os');
const root=path.resolve(__dirname,'..');
const pre=process.argv[2]||'mini';
let dir=path.join(root,'mini-preview');
if(process.argv[3]){
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'mini-'));
  fs.copyFileSync(path.resolve(process.argv[3]),path.join(dir,'game.js'));
  fs.copyFileSync(path.join(root,'mini','preview.html'),path.join(dir,'index.html'));
}
(async()=>{
  const b=await chromium.launch();
  const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
  const p=await ctx.newPage();
  const errs=[];
  p.on('pageerror',e=>errs.push('pageerror: '+e.message));
  p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text())});
  await p.goto('file://'+path.join(dir,'index.html'));
  await p.waitForTimeout(3500);                       // 启动画面（健康游戏忠告）
  await p.screenshot({path:pre+'-1-start.png'});
  const tap=async(x,y,ms=80)=>{await p.mouse.move(x,y);await p.mouse.down();await p.waitForTimeout(ms);await p.mouse.up()};
  await tap(195,560);await p.waitForTimeout(1500);     // 点画面 / 开始按钮
  await p.screenshot({path:pre+'-2-menu.png'});
  await tap(195,560);await p.waitForTimeout(2000);
  await p.screenshot({path:pre+'-3-level.png'});
  for(const ms of [450,550,650]){await p.keyboard.down('Space');await p.waitForTimeout(ms);await p.keyboard.up('Space');await p.waitForTimeout(1800)}
  await p.screenshot({path:pre+'-4-jumps.png'});
  console.log(errs.length?errs.join('\n'):'no page errors');
  await b.close();
})();
