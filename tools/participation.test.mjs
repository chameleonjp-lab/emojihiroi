import test from'node:test';import assert from'node:assert/strict';import vm from'node:vm';import{readFileSync}from'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');const nameCode=html.slice(html.indexOf('function getPlayerName()'),html.indexOf('function buildBoard()'));const countdown=html.slice(html.indexOf('function startCountdown()'),html.indexOf('function startGame()'));const finish=html.slice(html.indexOf('function finishGame('),html.indexOf('function advanceTargetOrFinish('));
function setup(name=''){const sent=[],saved=[];const c=vm.createContext({t:(key,...args)=>key.replace(/\{(\d+)\}/g,(_,n)=>args[n]??''),playerNameInput:{value:name},GameSound:{play(){}},scoreQueue:{capture:name=>name?Object.freeze({id:'fixed',name}):null},CLIENT_VERSION:'test',RESULT_KEY:'result',localStorage:{removeItem:key=>saved.push('removed:'+key)},countdownNumberEl:{},window:{setTimeout:()=>1},savePlayerName:n=>saved.push(n),stopCountdown(){},stopTimer(){},stopSuperHint(){},showScreen(){},getElapsedSeconds:()=>12.34,WRONG_PENALTY_SECONDS:5,SCORE_SCALE:100,saveRetireResult(){},saveClearScore(){},saveResultSnapshot(){},showResult(){},loadResultRanking(){},submitScoreToSupabase:r=>sent.push(r),Array});vm.runInContext('let isCountingDown=false,isPlaying=false,board=[],targetOrder=[],targetIndex=0,totalWrongCount=0,currentTargetWrongCount=0,hintPenaltySeconds=0,hintUseCount=0,startTime=0,lastResult=null,submitSequence=0,currentPlayerName="",activePlay=null,rankingRequest=0,countdownTimerId=null;'+nameCode+countdown+finish+';globalThis.api={startCountdown,finishGame,play(){isPlaying=true;totalWrongCount=2;hintUseCount=1;hintPenaltySeconds=45;},get:()=>({lastResult,currentPlayerName,activePlay})};',c);return{c,api:c.api,sent,saved};}
test('blank/space names start without consent and never become public later',()=>{for(const name of['',' \t　 ']){const x=setup(name);x.api.startCountdown();x.c.playerNameInput.value='Later';x.api.play();x.api.finishGame(false);assert.equal(x.sent.length,0);assert.equal(x.api.get().lastResult.playerName,'');assert.equal(x.api.get().activePlay,null);}});
test('name snapshot preserves Unicode, existing penalty arithmetic and scale',()=>{const x=setup('名🦀');x.api.startCountdown();x.c.playerNameInput.value='Different';x.api.play();x.api.finishGame(false);assert.ok(x.saved.includes('removed:result'));assert.equal(x.sent.length,1);assert.equal(x.sent[0].playerName,'名🦀');assert.equal(x.sent[0].play.name,'名🦀');assert.equal(x.sent[0].finalSeconds,67.34);assert.equal(x.sent[0].scoreForRanking,6734);});
test('retirement never submits a score and repeated finish cannot submit twice',()=>{const x=setup('Name');x.api.startCountdown();x.api.play();x.api.finishGame(true);x.api.finishGame(false);assert.equal(x.sent.length,0);assert.equal(x.api.get().lastResult.isRetired,true);});
test('newer ranking request wins and server rank/participant rows remain intact',async()=>{const code=html.slice(html.indexOf('function parseLeaderboard('),html.indexOf('function restoreResultSnapshot('));const pending=[],list={children:[],replaceChildren(...nodes){this.children=nodes;}},status={};const context=vm.createContext({t:(key,...args)=>key.replace(/\{(\d+)\}/g,(_,n)=>args[n]??''),SCORE_SCALE:100,GAME_SLUG:'emojihiroi',formatSeconds:n=>n.toFixed(2)+'秒',isCurrentResult:r=>r===context.result,callRpc:(fn,p)=>{assert.equal(p.p_limit,30);return new Promise(resolve=>pending.push(resolve));},document:{getElementById:id=>id==='result-ranking'?list:status,createElement:tag=>({tag,textContent:'',append(...nodes){this.children=nodes;}}),createTextNode:text=>({textContent:text})}});context.result={};vm.runInContext('let rankingRequest=0,lastResult=result,rankingDisplayState="idle",rankingRows=[];'+code+';globalThis.read=loadResultRanking;',context);const a=context.read(),b=context.read();pending[1]([{rank_no:1,display_name:'same',best_score:1234},{rank_no:1,display_name:'same',best_score:1234}]);await b;pending[0]([{display_name:'old',best_score:900}]);await a;assert.equal(list.children.length,2);assert.equal(list.children[0].value,1);assert.equal(list.children[1].value,1);assert.equal(list.children[0].children[0].textContent,'same');assert.equal(list.children[0].children[2].textContent,'12.34秒');});
test('failed durable save remains visible instead of promising a reload-safe record',()=>{const code=html.slice(html.indexOf('function renderSubmissionStatus('),html.indexOf('async function submitScoreToSupabase('));let text='';const c=vm.createContext({t:k=>k,setSubmitStatus:t=>text=t,scoreQueue:{list:()=>[]},document:{getElementById:()=>({})}});vm.runInContext(code+';renderSubmissionStatus({submissionState:"pending",storageFailed:true,play:{id:"x"}})',c);assert.match(text,/再読み込み/);});
test('repeated start during play does not replace the receipt or board',()=>{const x=setup('A');x.api.startCountdown();x.api.play();const before=x.api.get().activePlay;x.c.playerNameInput.value='B';x.api.startCountdown();assert.equal(x.api.get().activePlay,before)});
test('inconsistent restored scores are held without deleting the original record',()=>{const code=html.slice(html.indexOf('function restoreResultSnapshot()'),html.indexOf('let queueStorage ='));const valid={playerName:'A',isRetired:false,submitId:1,actualSeconds:10,finalSeconds:10,wrongCount:0,wrongPenaltySeconds:0,hintUseCount:0,hintPenaltySeconds:0,scoreForRanking:1000,submissionState:'pending'};for(const patch of [{scoreForRanking:1},{wrongCount:.5},{hintPenaltySeconds:45},{finalSeconds:11},{scoreForRanking:Infinity}]){const raw=JSON.stringify({...valid,...patch});let shown=0;const c=vm.createContext({localStorage:{getItem:()=>raw},RESULT_KEY:'result',SCORE_SCALE:100,WRONG_PENALTY_SECONDS:5,HINT_PENALTY_SECONDS:45,showResult(){shown++},loadResultRanking(){}});vm.runInContext('let lastResult=null,submitSequence=0;'+code+';globalThis.restore=restoreResultSnapshot',c);assert.equal(c.restore(),false);assert.equal(shown,0);}});

// Two independent tabs share the latest result and durable per-ID queue, not UI state.
const queueScript=html.split('<script id="score-queue">')[1].split('</script>')[0];
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
function resultTab(store,send,render=()=>{}) {
  const c=vm.createContext({localStorage:store,GAME_SLUG:'emojihiroi',RESULT_KEY:'result',
    SCORE_SCALE:100,WRONG_PENALTY_SECONDS:5,HINT_PENALTY_SECONDS:45,callRpc:send,
    document:{getElementById:()=>({})},showResult(){},renderSubmissionStatus:render,loadResultRanking(){}});
  vm.runInContext([
    queueScript,'let lastResult=null,submitSequence=0,scoreQueue;',
    section('function isCurrentResult(', 'async function callRpc('),
    section('function saveResultSnapshot(', 'function renderSubmissionStatus('),
    section('async function submitScoreToSupabase(', 'function parseLeaderboard('),
    section('function restoreResultSnapshot()', 'function buildGameShareText()'),
    'globalThis.api={scoreQueue,restoreResultSnapshot,get:()=>lastResult,begin(){lastResult=null;localStorage.removeItem(RESULT_KEY)},finish(result){lastResult=result;submitSequence=result.submitId;saveResultSnapshot();return submitScoreToSupabase(result)}}'
  ].join('\n'),c);
  return c.api;
}
const id='10000000-0000-4000-8000-000000000001';
function named(){return {submitId:1,isRetired:false,playerName:'A',actualSeconds:10,finalSeconds:10,
  wrongCount:0,wrongPenaltySeconds:0,hintUseCount:0,hintPenaltySeconds:0,scoreForRanking:1000,
  play:{id,name:'A',clientVersion:'test'},submissionState:'pending'};}
function memory(){
  const rows=new Map();
  return {get length(){return rows.size},key:i=>[...rows.keys()][i],setItem:(k,v)=>rows.set(k,v),
    getItem:k=>rows.get(k)??null,removeItem:k=>rows.delete(k)};
}
const ack=[{accepted:true,result_normalized_name:'A',result_display_name:'A',result_first_score:1000,
  result_best_score:1000,result_play_count:1,was_duplicate:false,is_first_play:true,is_new_best:true}];
test('delayed acceptance and failure never write another tab’s result or recreate a cleared result',async()=>{
  for(const outcome of ['submitted','failed'])for(const phase of ['restart','guest','corrupt']){
    const storage=memory();
    let release;
    const a=resultTab(storage,()=>new Promise(r=>{release=r})),b=resultTab(storage);
    const sent=a.finish(named());
    b.begin();
    if(phase==='guest')await b.finish({...named(),playerName:'',play:null,submissionState:'guest'});
    if(phase==='corrupt')storage.setItem('result','{');
    const latest=storage.getItem('result');
    release(outcome==='submitted'?ack:[]);
    await sent;
    assert.equal(a.get().submissionState,outcome);
    assert.equal(storage.getItem('result'),latest);
    const fresh=resultTab(storage);
    assert.equal(fresh.restoreResultSnapshot(),phase==='guest');
    if(phase==='guest')assert.equal(fresh.get().submissionState,'guest');
    assert.equal(JSON.parse(storage.getItem(a.scoreQueue.prefix+id)).state,outcome==='submitted'?'submitted':'pending');
  }
});
test('restore binds the matching UUID, name, version, game and score, not a stale warning or damaged receipt',async()=>{
  const storage=memory(),a=resultTab(storage,async()=>ack);
  await a.finish(named());
  const key=a.scoreQueue.prefix+id,raw=storage.getItem(key),receipt=JSON.parse(raw);
  const saved=JSON.stringify({...named(),storageFailed:true});
  storage.setItem('result',saved);
  for(const [record,state,warning] of [[raw,'submitted',false],
    [JSON.stringify({...receipt,state:'sending'}),'pending',false],
    [JSON.stringify({...receipt,state:'rejected'}),'rejected',false],
    ['{','failed',true],[null,'failed',true],
    [JSON.stringify({...receipt,state:'conflict'}),'failed',true],
    ...Object.keys(receipt.payload).map(k=>[JSON.stringify({...receipt,payload:{...receipt.payload,[k]:k==='p_score'?1234:'other'}}),'failed',true])]){
    if(record===null)storage.removeItem(key);else storage.setItem(key,record);
    const fresh=resultTab(storage);
    assert.equal(fresh.restoreResultSnapshot(),true);
    assert.equal(fresh.get().submissionState,state);assert.equal(fresh.get().storageFailed,warning);
    assert.equal(storage.getItem('result'),saved);assert.equal(storage.getItem(key),record);
  }
  storage.setItem(key,raw);
  const denied=resultTab({...storage,getItem:k=>{if(k===key)throw Error('read denied');return storage.getItem(k)}});
  assert.equal(denied.restoreResultSnapshot(),true);assert.equal(denied.get().storageFailed,true);
  assert.notEqual(denied.get().submissionState,'submitted');
});
test('in-flight disk conflict replaces sending only for the matching original payload',async()=>{
  for(const reply of [ack,[]])for(const same of [true,false]){
    const storage=memory(),seen=[];
    let release;
    const a=resultTab(storage,()=>new Promise(r=>{release=r}),result=>seen.push(result.submissionState));
    const sent=a.finish(named()),key=a.scoreQueue.prefix+id;
    assert.equal(seen.at(-1),'sending');
    const disk=JSON.parse(storage.getItem(key));
    disk.payload.p_score++;
    const corrupt=JSON.stringify(disk);
    storage.setItem(key,corrupt);
    storage.setItem('result','newer tab');
    if(!same)a.get().scoreForRanking++;
    const before=seen.length;
    release(reply);await sent;
    assert.deepEqual(seen.slice(before),same?['conflict']:[]);
    assert.equal(a.scoreQueue.savedStatus(named().play,1000),null);
    assert.equal(storage.getItem('result'),'newer tab');
    assert.equal(storage.getItem(key),corrupt);
  }
});
test('a live ACK with failed tombstone persistence does not claim a durable save',async()=>{
  const storage=memory(),write=storage.setItem;
  storage.setItem=(k,v)=>{if(JSON.parse(v).state==='submitted')throw Error('full');write(k,v)};
  const a=resultTab(storage,async()=>ack);
  await a.finish(named());
  assert.equal(a.get().submissionState,'submitted');
  assert.equal(a.get().storageFailed,true);
  assert.equal(JSON.parse(storage.getItem(a.scoreQueue.prefix+id)).state,'sending');
  assert.equal(a.scoreQueue.list().length,0);
  assert.equal(JSON.parse(storage.getItem('result')).submissionState,'pending');
});

const nextId='20000000-0000-4000-8000-000000000002';
test('same result accepted after reload: delayed failure settles only its own UUID',async()=>{
  const store=memory(),states=[],calls=[];
  let fail;
  const a=resultTab(store,(_,p)=>new Promise((_,reject)=>{calls.push(p);fail=reject}),r=>states.push(r.submissionState));
  const first=a.finish(named());
  assert.equal(states.at(-1),'sending');
  const b=resultTab(store,async(_,p)=>{calls.push(p);return ack});
  assert.equal(b.restoreResultSnapshot(),true);
  await b.scoreQueue.drain();
  assert.equal(b.get().submissionState,'submitted');
  b.begin();
  const next=named();next.play.id=nextId;
  await b.finish(next);
  const latest=store.getItem('result');
  fail(Error('response lost'));await first;
  await a.scoreQueue.drain();
  assert.equal(states.at(-1),'submitted');
  assert.equal(a.get().play.id,id);assert.equal(b.get().play.id,nextId);
  assert.equal(store.getItem('result'),latest);
  const reopened=resultTab(store);
  assert.equal(reopened.restoreResultSnapshot(),true);
  assert.equal(reopened.get().play.id,nextId);
  assert.equal(reopened.get().submissionState,'submitted');
  assert.deepEqual(calls.map(p=>p.p_submission_id),[id,id,nextId]);
  assert.deepEqual({...calls[0]},{...calls[1]});
});

for(const order of ['fresh','prefetched','read blocked then recovered','legacy status'])
test('a conflicting score is held independently: '+order,async()=>{
  const store=memory(),seed=resultTab(store),saved=named(),calls=[];
  if(order==='legacy status')saved.submissionState='submitted';
  store.setItem('result',JSON.stringify(saved));
  seed.scoreQueue.enqueue(saved.play,999);
  seed.scoreQueue.enqueue({...saved.play,id:nextId},1000);
  const key=seed.scoreQueue.prefix+id,raw=store.getItem(key),snapshot=store.getItem('result');
  const b=resultTab(store,async(_,p)=>{calls.push(p.p_submission_id);return ack});
  if(order==='prefetched')b.scoreQueue.list();
  const read=store.getItem;
  if(order==='read blocked then recovered')store.getItem=k=>{if(k===key)throw Error('denied');return read(k)};
  assert.equal(b.restoreResultSnapshot(),true);
  store.getItem=read;
  await b.scoreQueue.drain();await b.scoreQueue.drain();
  assert.deepEqual(calls,[nextId]);
  assert.equal(store.getItem(key),raw);assert.equal(store.getItem('result'),snapshot);
  assert.equal(b.get().storageFailed,true);assert.notEqual(b.get().submissionState,'submitted');
  assert.equal(JSON.parse(store.getItem(seed.scoreQueue.prefix+nextId)).state,'submitted');
});

test('same name and score on the next play cannot settle an unacknowledged earlier UUID',async()=>{
  const store=memory();
  let fail;
  const a=resultTab(store,()=>new Promise((_,reject)=>{fail=reject}));
  const first=a.finish(named());
  const b=resultTab(store,async(_,p)=>{
    if(p.p_submission_id===id)throw Error('still offline');
    return ack;
  });
  b.begin();const next=named();next.play.id=nextId;
  await b.finish(next);
  fail(Error('earlier response lost'));await first;
  assert.equal(a.get().submissionState,'failed');assert.equal(b.get().submissionState,'submitted');
  assert.equal(JSON.parse(store.getItem(a.scoreQueue.prefix+id)).state,'pending');
  assert.equal(JSON.parse(store.getItem(b.scoreQueue.prefix+nextId)).state,'submitted');
  const fresh=resultTab(store);assert.equal(fresh.restoreResultSnapshot(),true);
  assert.equal(fresh.get().play.id,nextId);assert.equal(fresh.get().submissionState,'submitted');
});
