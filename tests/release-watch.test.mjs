import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTask} from 'node:timers/promises';
import {watchRelease,resumeForRoom} from '../public/client/release-watch.js';
import {renderPage} from '../core/html.mjs';

test('active and returning tabs compare the live build with the loaded document and coalesce checks',async()=>{
  const loaded=crypto.randomUUID(),newer=crypto.randomUUID();
  let serving=loaded, response, checks=0;
  const events={},seen=[];
  const page={
    async fetch(url,opts){
      assert.equal(url,'/api/release');assert.equal(opts.cache,'no-store');checks++;
      return response || Response.json({release:serving});
    },
    setInterval(fn,ms){assert.equal(ms,10000);events.timer=fn},
    addEventListener(name,fn){events[name]=fn},
    document:{visibilityState:'visible',addEventListener(name,fn){events[name]=fn}}
  };
  assert.ok(renderPage(loaded).includes('data-release="'+loaded+'"'));
  watchRelease(loaded,release=>seen.push(release),page);
  await nextTask();
  assert.deepEqual(seen,[]);
  response=new Response('offline',{status:503});await events.online();
  response=new Response('<html>Sign in</html>');await events.timer();
  assert.deepEqual(seen,[]);
  response=null;serving=newer;
  page.document.visibilityState='hidden';events.visibilitychange();
  const previous=checks;
  page.document.visibilityState='visible';events.visibilitychange();events.pageshow();
  await nextTask();
  assert.equal(checks,previous+1);assert.deepEqual(seen,[newer]);
});
test('only matching room history with two distinct private tickets can resume',()=>{
  const entry={room:'cove-123',previousTicket:'1'.repeat(64),ticket:'2'.repeat(64)};
  assert.equal(resumeForRoom({parlorResume:entry},entry.room),entry);
  assert.equal(resumeForRoom({parlorResume:entry},'other-room'),null);
  assert.equal(resumeForRoom({},entry.room),null);
  assert.equal(resumeForRoom({parlorResume:{...entry,ticket:entry.previousTicket}},entry.room),null);
});
