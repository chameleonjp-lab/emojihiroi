const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('tools/share-visual.cjs','utf8').match(/e\.evaluate\((el=>\{[\s\S]*?\n \})\);/)[1];
function geometry({clip=false,outside=false}={}){const style={opacity:'1',overflowX:'visible',overflowY:'visible',pointerEvents:'auto'},rect=(x,y,w,h)=>({x,y,left:x,top:y,right:x+w,bottom:y+h,width:w,height:h});const root={tagName:'HTML',id:'',parentElement:null,clientLeft:0,clientTop:0,clientWidth:874,clientHeight:402,scrollTop:323,getBoundingClientRect:()=>rect(0,-323,874,786),style:{...style,overflowX:'hidden',overflowY:'auto'}},body={tagName:'BODY',id:'',parentElement:root,clientLeft:0,clientTop:0,clientWidth:874,clientHeight:786,scrollTop:0,getBoundingClientRect:()=>rect(0,-323,874,786),style:{...root.style}},parent={tagName:'DIV',id:'',parentElement:body,clientLeft:0,clientTop:0,clientWidth:368,clientHeight:clip?40:49,scrollTop:0,getBoundingClientRect:()=>rect(253,176,368,clip?40:49),style:{...style,overflowY:clip?'hidden':'visible'}},el={parentElement:parent,getBoundingClientRect:()=>rect(253,outside?-8:176,368,48),contains:()=>false};el.style=style;return vm.runInNewContext('('+source+')(el)',{el,innerWidth:874,innerHeight:402,getComputedStyle:e=>e.style,document:{scrollingElement:root,elementFromPoint:()=>el}})}
test('scrolled root uses viewport client box, not translated document box',()=>{const a=geometry();assert.equal(a.unclipped,true);assert.equal(a.viewport,true)});
test('ordinary partially clipping parent still rejects',()=>assert.equal(geometry({clip:true}).unclipped,false));
test('root viewport partial offscreen still rejects',()=>assert.equal(geometry({outside:true}).viewport,false));

test('target style resolved once and final pointer property read after hit test',()=>{
 const rect={x:0,y:0,left:0,top:0,right:48,bottom:48,width:48,height:48};
 const targetStyle={opacity:'0.5',pointerEvents:'auto'};
 const root={tagName:'HTML',id:'',parentElement:null,clientLeft:0,clientTop:0,clientWidth:80,clientHeight:80,scrollTop:0,getBoundingClientRect:()=>rect,style:{opacity:'0.8',overflowX:'visible',overflowY:'visible'}};
 const el={parentElement:root,getBoundingClientRect:()=>rect,contains:()=>false};
 const reads=[];
 const a=vm.runInNewContext('('+source+')(el)',{
  el,innerWidth:80,innerHeight:80,
  getComputedStyle:n=>{reads.push(n);return n===el?targetStyle:n.style;},
  document:{scrollingElement:root,elementFromPoint:()=>{targetStyle.pointerEvents='none';return el;}},
 });
 assert.equal(a.pointer,'none');assert.equal(a.opacity,0.4);assert.equal(a.hit,true);
 assert.equal(a.unclipped,true);assert.equal(a.viewport,true);assert.equal(a.ancestors.length,1);
 assert.deepEqual(reads,[el,root]);
});
