/* Run against the generated --sdk index.html. Only the SDK network response is mocked.
   DevTools supplies deterministic end-of-level and failure fixtures outside the shipped game. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

// The release must reach the browser during the pause, without a blur or pointercancel.
async function checkGroundCharge(page, debug, signal, state) {
 const inputs = [
  {name:'keyboard', end:'keyup', press:()=>page.keyboard.down('Space'), release:()=>page.keyboard.up('Space')},
  {name:'touch', end:'pointerup',
   press:()=>debug.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:480,y:280}]}),
   release:()=>debug.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
 ];
 await page.evaluate(()=>{
  window.inputEvents=[];
  for(const type of ['keyup','pointerup','pointercancel','blur']){
   window.addEventListener(type,event=>{
    if(event.isTrusted && (type!=='blur' || event.target===window))
     window.inputEvents.push({type, pointerType:event.pointerType});
   },true);
  }
 });
 const outcomes=[];
 for(const input of inputs){
  await page.evaluate(()=>{fixture.start(0);inputEvents.length=0});
  await input.press();
  await page.waitForFunction(()=>fixture.read().charge>0.1);
  const before=await state();
  assert.equal(before.on,0);
  await signal('pause');
  await input.release();
  const events=await page.evaluate(()=>inputEvents);
  assert.deepEqual(events.map(e=>e.type),[input.end]);
  if(input.name==='touch')assert.equal(events[0].pointerType,'touch');
  await signal('resume');
  await page.waitForFunction(t=>fixture.read().physicsTime>t+0.08,before.physicsTime);
  const after=await state();
  const outcome={input:input.name,resumeJumps:after.jumps-before.jumps,ground:after.on,freshJumps:null};
  if(after.on===0){
   await input.press();
   await page.waitForFunction(()=>fixture.read().charge>0.1);
   await input.release();
   await page.waitForFunction(n=>fixture.read().jumps>n,after.jumps);
   outcome.freshJumps=(await state()).jumps-after.jumps;
  }
  outcomes.push(outcome);
 }
 console.log('Ground charge regression:',outcomes);
 for(const outcome of outcomes){
  assert.equal(outcome.resumeJumps,0,outcome.input+' jumped on resume');
  assert.equal(outcome.ground,0);
  assert.equal(outcome.freshJumps,1);
 }
}

async function main() {
 const file = process.argv[2], url = pathToFileURL(file).href;
 const browser = await chromium.launch({executablePath: process.env.CHROME_PATH, headless: true});
 try {
  const page = await browser.newPage({viewport:{width:960,height:560},hasTouch:true});
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route('https://integration.gamepix.com/sdk/v3/gamepix.sdk.js', route => route.fulfill({
   contentType:'application/javascript',body:`
    window.calls=[];window.handlers={};
    function ad(type){calls.push(type);return new Promise((resolve,reject)=>{window.finish=(result)=>result==='error'?reject(Error('SDK error')):resolve(result)})}
    window.GamePix={events:{on:(name,fn)=>handlers[name]=fn},
     lifecycle:{loading:n=>calls.push('loading-'+n),loaded:async()=>{calls.push('loaded')},gameStart:()=>calls.push('start')},
     ads:{interstitial:()=>ad('interstitial'),reward:()=>ad('reward')}};
   `}));
  const debug = await page.context().newCDPSession(page);
  await debug.send('Debugger.enable');
  const lines = fs.readFileSync(file,'utf8').split('\n');
  const lineNumber = lines.findIndex(line=>line.startsWith('window.__ppHost='));
  assert.ok(lineNumber>0);
  const bp = await debug.send('Debugger.setBreakpointByUrl',{url,lineNumber});
  const prepare = new Promise((resolve,reject)=>debug.once('Debugger.paused',async event=>{
   try {
    const result=await debug.send('Debugger.evaluateOnCallFrame',{callFrameId:event.callFrames[0].callFrameId,
     expression:`window.fixture={start:startLevel,win:onWin,shop:openShop,fail(){startLevel(3);GS.mode='crash';failsHere=3;
      GS.s.jumps=3;GS.s.safe={on:0,dx:0,y:GS.s.y,stack:[],claim:[],cpd:[]};showFail()},
      read:()=>({level:GS.L.i,mode:GS.mode,x:GS.s.x,y:GS.s.y,jumps:GS.s.jumps,charge:GS.s.charge,physicsTime:GS.s.t,on:GS.s.on,coins:COINS,revived:GS.revived,muted,hostPaused,time:GS.time})}`});
    assert.ok(!result.exceptionDetails);
    await debug.send('Debugger.removeBreakpoint',{breakpointId:bp.breakpointId});
    await debug.send('Debugger.resume');resolve();
   } catch(err) { reject(err) }
  }));
  await Promise.all([prepare,page.goto(url)]);
  const state=()=>page.evaluate(()=>fixture.read());
  const count=type=>page.evaluate(t=>calls.filter(x=>x===t).length,type);
  const signal=name=>page.evaluate(n=>handlers[n](),name);
  const win=async()=>{await page.evaluate(()=>fixture.win());await page.locator('#winL').waitFor()};
  await page.waitForFunction(()=>window.fixture?.read().mode==='play');
  assert.deepEqual(await page.evaluate(()=>calls),['loading-100','loaded','start']);
  await checkGroundCharge(page,debug,signal,state);
  await page.evaluate(()=>fixture.start(0));
  await page.keyboard.down('Space');await page.waitForTimeout(460);await page.keyboard.up('Space');
  await page.waitForFunction(()=>fixture.read().on<0);
  await signal('pause');const mid=await state();await page.waitForTimeout(450);
  assert.deepEqual(await state(),mid);await signal('resume');
  await page.waitForFunction(t=>fixture.read().time>t,mid.time);
  await page.locator('#pauseB').click();await signal('pause');await signal('resume');
  assert.equal((await state()).mode,'paused');await page.locator('#pGo').click();
  await page.evaluate(()=>document.querySelector('#muteB').click());
  assert.equal((await state()).muted,true);await signal('pause');await signal('resume');
  assert.equal((await state()).muted,true);
  await page.evaluate(()=>fixture.start(0));await win();await page.waitForTimeout(4200);
  assert.equal((await state()).level,0);await page.locator('#wNext').click();
  assert.equal(await count('interstitial'),0);assert.equal((await state()).level,1);
  await win();await page.waitForTimeout(1100);await signal('pause');
  const label=await page.locator('#wNext').textContent();
  await page.waitForTimeout(4300);assert.equal(await page.locator('#wNext').textContent(),label);
  assert.equal((await state()).level,1);await signal('resume');
  await page.waitForFunction(()=>fixture.read().level===2);
  assert.equal(await count('interstitial'),0);
  console.log('PASS lifecycle, airborne host pause, manual pause, mute, first delivery, full level-2 countdown (no click / zero ads)');
  await page.evaluate(()=>fixture.start(1));await win();
  await page.locator('#wNext').click();
  await page.evaluate(()=>document.querySelector('#wNext').click());
  assert.equal(await count('interstitial'),1);await page.evaluate(()=>finish({success:false}));
  await page.waitForFunction(()=>fixture.read().level===2);
  for(const id of ['fRevive','fSkip','sAd']){
   for(const result of [{success:false,message:'no fill'},{success:false,message:'cancelled'},'error',{success:true}]){
    await page.evaluate(id=>id==='sAd'?fixture.shop():fixture.fail(),id);
    const before=await state(),requests=await count('reward');
    await page.locator('#'+id).click();
    await page.evaluate(id=>document.getElementById(id).click(),id);
    assert.equal(await count('reward'),requests+1);
    await page.evaluate(r=>finish(r),result);const after=await state();
    const success=result.success===true;
    if(id==='sAd')assert.equal(after.coins-before.coins,success?60:0);
    else if(id==='fRevive')assert.equal(after.revived,success);
    else assert.equal(after.level,before.level+(success?1:0));
   }
  }
  const adCount=await page.evaluate(()=>calls.length);
  await page.evaluate(()=>fixture.fail());await page.locator('#fRetry').click();
  assert.equal((await state()).mode,'play');assert.equal(await page.evaluate(()=>calls.length),adCount);
  assert.deepEqual(errors,[]);console.log('PASS manual next no-fill, free retry, 12 reward cases with duplicate clicks, no page errors');
 } finally {await browser.close()}
}
main().catch(err=>{console.error(err);process.exitCode=1});
