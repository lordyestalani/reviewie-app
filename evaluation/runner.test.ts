import assert from 'node:assert/strict';
import test from 'node:test';
import {runTrial, type TrialPage} from './runner.ts';
import {fixtureProvider} from './simulate.ts';
import {loadSource} from './source.ts';

const sample: TrialPage = {page:1,text:'Cache: A small store of recently used data.',blocks:[
  {id:'p1-1',page:1,kind:'glossary',origin:'geometry',start:0,end:43,text:'Cache: A small store of recently used data.'},
]};

test('counts extraction, proposal, verification, deduplication and saved cards', async () => {
  const result = await runTrial({id:'fixture', pages:[sample], mode:'enrichment', trial:1,
    transport:fixtureProvider, now:()=>0, digest:'fixture-hash', revision:'test'});
  assert.deepEqual(result.summary.counts,{pages:1,textPages:1,imagePages:0,blocks:1,localCards:1,
    proposed:3,rejected:1,verified:2,workerDuplicates:1,workerAccepted:1,mergedDuplicates:1,retained:1,retainedChoices:0});
  assert.equal(result.summary.requests,1);
  assert.equal(result.summary.usage.providerStarts,2);
  assert.equal(result.summary.usage.reportedNeurons,null);
  assert(Number(result.summary.usage.estimatedNeurons) > 0);
  assert.equal(result.summary.firstUsableSaveMs,0);
  assert(!JSON.stringify(result.summary).includes('recently used'));
});

test('a failed retry stays independent from a cold run', async () => {
  const result=await runTrial({id:'fixture',pages:[sample],mode:'direct',trial:1,
    retryPage:1,transport:async()=>({status:503,body:{failedPages:[{page:1,reason:'provider_unavailable'}]}}),
    digest:'fixture-hash',revision:'test',now:()=>0});
  assert.equal(result.summary.run,'retry');
  assert.equal(result.summary.firstUsableSaveMs,null);
  assert.deepEqual(result.summary.failures,[{page:1,reason:'provider_unavailable'}]);
  assert.equal(result.summary.usage.reportedNeurons,null);
  assert.equal(result.summary.counts.proposed,null);
});

test('processes real fixture PDFs and keeps the simulated mode results reproducible', async () => {
  const { pages, digest } = await loadSource({ id:'fixture', split:'development',
    pages:[{ page:1, title:'Definitions', lines:['Cache: A small store of recently used data.'] }] }, new URL('./',import.meta.url));
  assert.equal(digest.length, 64);
  assert.equal(pages[0].blocks.find(block=>block.kind==='glossary')?.page,1);
  for (const mode of ['local','enrichment','direct','direct-quiz'] as const) {
    const options = {id:'fixture',mode,pages,digest,trial:1,revision:'test',transport:fixtureProvider,now:()=>0};
    const first = await runTrial(options);
    const second = await runTrial(options);
    assert.deepEqual(first.summary, second.summary);
    assert.equal(first.summary.counts.retained,1);
    assert.equal(first.summary.counts.retainedChoices,mode==='direct-quiz' ? 1 : 0);
    assert.equal(first.summary.requests,mode==='local' ? 0 : 1);
  }
});

test('batches adjacent text, isolates images, and leaves remaining pages unsubmitted at the request cap', async () => {
  const images = new Set([3,5]);
  const pages = Array.from({length:5},(_,index)=>({ page:index+1,text:sample.text,blocks:[],
    ...(images.has(index+1) ? {image:'data:image/png;base64,YQ=='} : {}) }));
  const options = {id:'fixture',pages,mode:'direct' as const,trial:1,digest:'fixture-hash',revision:'test',now:()=>0,
    transport: async () => ({status:200,body:{cards:[]}})};
  const complete = await runTrial(options);
  assert.deepEqual(complete.summary.requestGroups.map(request=>request.pages),[[1,2],[3],[4],[5]]);
  const limited = await runTrial({...options,maxRequests:2});
  assert.deepEqual(limited.summary.unsubmittedPages,[4,5]);
  assert.equal(limited.summary.usage.providerStarts,null);
});
