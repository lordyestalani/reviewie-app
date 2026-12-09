import { normalizeQuote } from '../src/contracts.ts';
import type { AiBinding } from '../src/inference.ts';
import { reservationCost } from '../src/demo.ts';
import worker from '../src/worker.ts';
import type {Transport} from './runner.ts';

export const fixtureProvider: Transport = async input => {
  let proposed = 0;
  let verified = 0;
  let estimatedNeurons = 0;
  const ai: AiBinding = { async run(_model, modelInput) {
    estimatedNeurons += reservationCost(modelInput);
    const message = modelInput.messages[1].content;
    const data = JSON.parse(typeof message === 'string' ? message : message.find(part => part.type === 'text')!.text);
    if (data.candidates) {
      verified += data.candidates.length;
      return { response: { confirmed: data.candidates.map((_: unknown, index: number) => index), confirmedChoices: input.deferChoices ? [] : [0] } };
    }
    const quote = 'Cache: A small store of recently used data.';
    const block = data.evidenceBlocks?.find((candidate: { text: string }) => normalizeQuote(candidate.text).includes(quote))?.id;
    if (!block && !normalizeQuote(data.text ?? '').includes(quote)) return { response: { cards: [] } };
    const card = {
      page: data.page, concept:'Cache', question:'What does Cache mean in this handout?',
      explanation:'A small store of recently used data.', expectedIdeas:['A small store of recently used data.'],
      evidence: { kind: 'text', quote, ...(block ? { blockId: block } : {}) },
      ...(input.deferChoices ? {} : { choice: { stem: 'What is a cache?', correctId: 'a', options: [
        { id: 'a', label: 'A small store of recently used data' }, { id: 'b', label: 'The original data store' }, { id: 'c', label: 'A queue of new requests' },
      ] } }),
    };
    proposed += 3;
    return {response:{cards:[card, card, {...card,evidence:{kind:'text',quote:'Fabricated quotation.'}}]}};
  } };
  const response = await worker.fetch(new Request('http://evaluation.invalid/api/generate', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(input),
  }), {AI:ai,QUIZ_GENERATION:'true'});
  return {status:response.status,body:await response.json(),observed:{proposed,verified,estimatedNeurons}};
};
