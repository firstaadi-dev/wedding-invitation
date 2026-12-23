import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const canonical='/d291b953-df84-463b-8319-80aff739c16a';
const source=readFileSync('frontend/access.js','utf8')
  .replaceAll("import('./identification.js')",'loadIdentification()')
  .replace(/open\(\);\s*$/,'globalThis.finished = open();');
async function access(path,storage,{fail=false,token='a'.repeat(27)}={}) {
  const location=new URL('https://invitation.example'+path);
  let redirected,loaded=0;
  const retry={hidden:true,addEventListener(){}};
  const context=vm.createContext({
    location:Object.assign(location,{replace(value){redirected=value;}}),
    history:{replaceState(_state,_title,path){location.href=new URL(path,location).href;}},
    sessionStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    document:{querySelector:selector=>selector==='#retry'?retry:selector.startsWith('meta')?{content:canonical}:{}},
    async loadIdentification(){
      loaded++;
      assert.equal(location.pathname,canonical);assert.equal(location.hash,'');assert.equal(location.search,'?access=1');
      return {identify:async id=>{assert.equal(id,'challenge');return {event_id:'event'};}};
    },
    async fetch(path,options){
      assert.equal(location.pathname,canonical);assert.equal(location.hash,'');
      const data=JSON.parse(options.body);
      if(path.endsWith('/challenge'))assert.deepEqual(data,{token});
      else assert.deepEqual(data,{challenge:'challenge',eventId:'event'});
      return {ok:!fail,json:async()=>fail?{error:'try again'}:{challenge:'challenge'}};
    },
  });
  new vm.Script(source).runInContext(context);await context.finished;
  return {redirected,loaded,retry};
}
test('guest code is stripped before Fingerprint imports and token is removed after verification',async()=>{
  const storage=new Map();const result=await access('/u/'+'a'.repeat(27),storage);
  assert.equal(result.redirected,canonical);assert.equal(result.loaded,1);assert.equal(storage.size,0);
});
test('failed verification survives a canonical reload, and legacy fragments still work',async()=>{
  const storage=new Map();const failed=await access('/u/'+'a'.repeat(27),storage,{fail:true});
  assert.equal(failed.loaded,0);assert.equal(failed.retry.hidden,false);
  assert.equal(storage.get('invitation-token:'+canonical),'a'.repeat(27));
  assert.equal((await access(canonical+'?access=1',storage)).redirected,canonical);
  const token='b'.repeat(43);
  assert.equal((await access(canonical+'#'+token,storage,{token})).redirected,canonical);
  assert.equal(storage.size,0);
});

async function failure({code,status=403,error='Gagal',agentFails=false,phone='6281234567890'}) {
  const location=new URL('https://invitation.example/u/'+'a'.repeat(27));
  const elements={'#retry':{hidden:true,addEventListener(){}},'#access-help':{hidden:true},'#contact-host':{hidden:true},'#access-message':{}};
  const storage=new Map();
  const context=vm.createContext({
    location:Object.assign(location,{replace(){assert.fail('must not open');}}),
    history:{replaceState(_s,_t,path){location.href=new URL(path,location).href;}},
    sessionStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    document:{querySelector:selector=>selector==='meta[name="host-whatsapp"]'?{content:phone}:selector.startsWith('meta')?{content:canonical}:elements[selector]||{}},
    async loadIdentification(){
      if (agentFails) throw new Error('blocked by client');
      return {identify:async()=>({event_id:'event'})};
    },
    async fetch(path){
      if (path.endsWith('/challenge')) return {ok:true,json:async()=>({challenge:'challenge'})};
      return {ok:false,status,json:async()=>({error,code})};
    },
  });
  new vm.Script(source).runInContext(context);await context.finished;
  return {elements,storage};
}
test('a blocked Fingerprint agent explains ad blockers and offers retry and the host contact',async()=>{
  const {elements,storage}=await failure({agentFails:true});
  assert.equal(elements['#access-message'].textContent,'Pemeriksaan perangkat belum dapat dimuat.');
  assert.match(elements['#access-help'].textContent,/pemblokir iklan/);
  assert.equal(elements['#access-help'].hidden,false);
  assert.equal(elements['#retry'].hidden,false);
  assert.equal(elements['#contact-host'].hidden,false);
  const contact=new URL(elements['#contact-host'].href);
  assert.equal(contact.origin+contact.pathname,'https://api.whatsapp.com/send');
  assert.equal(contact.searchParams.get('phone'),'6281234567890');
  assert.doesNotMatch(elements['#contact-host'].href,/a{27}/);
  assert.equal(storage.get('invitation-host:'+canonical),'6281234567890');
});
test('a full device limit hides retry but keeps the host contact',async()=>{
  const {elements}=await failure({code:'device_limit',error:'Batas akses undangan ini sudah tercapai (3 browser).'});
  assert.equal(elements['#retry'].hidden,true);
  assert.match(elements['#access-help'].textContent,/browser yang pertama/);
  assert.equal(elements['#contact-host'].hidden,false);
  assert.match(decodeURIComponent(elements['#contact-host'].href),/Batas akses undangan ini sudah tercapai/);
});
test('without a valid host number no contact link is shown',async()=>{
  const {elements}=await failure({code:'device_limit',phone:'not-a-number'});
  assert.equal(elements['#contact-host'].hidden,true);
});
