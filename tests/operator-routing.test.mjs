import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildOperatorPacket} from '../operator-routing.mjs';
const policy = JSON.parse(readFileSync(new URL('../data/codex/context.json',import.meta.url))).operatorPolicy;
test('Astra is primary and one direct packet preserves task and approved scope',()=>{
  const packet=buildOperatorPacket(policy,{task:'DEV-034: keep the completed header fix; verify mobile navigation.'});
  assert.match(packet,/GPT-6 Astra in Codex \(gpt-6-astra\)/);
  assert.match(packet,/Claude → Grok Bot → Cursor → Hermes 2.0/);
  assert.match(packet,/DEV-034: keep the completed header fix/);
  assert.match(packet,/PDF-to-WordPress refactoring remains audit-only/);
  assert.equal(policy.automaticDispatch,false);
});
test('fallback requires stopped predecessor and reason, then carries the same next action',()=>{
 for(const options of [{target:'claude',task:'next'}, {target:'claude',task:'next',reason:'primary unavailable'}, {target:'claude',task:'next',priorStopped:true}]) assert.throws(()=>buildOperatorPacket(policy,options),/prior executor/);
 assert.match(buildOperatorPacket(policy,{target:'claude',task:'next',reason:'primary unavailable',priorStopped:true}),/Selected operator: Claude/);
});
test('blocked or unknown executors and empty or oversized packets fail without dispatch',()=>{
 assert.throws(()=>buildOperatorPacket(policy,{target:'hermes',task:'next'}),/blocked/);
 assert.throws(()=>buildOperatorPacket(policy,{target:'unknown',task:'next'}),/configured/);
 assert.throws(()=>buildOperatorPacket(policy),/Add a task/);
 assert.throws(()=>buildOperatorPacket(policy,{task:'a'.repeat(12001)}),/12,000/);
});
import {onShift, shiftForHour} from '../operator-routing.mjs';
const board = JSON.parse(readFileSync(new URL('../data/codex/development-board.json',import.meta.url)));
test('every function has an available primary and a different available backup for all 24 hours',()=>{
 assert.ok(policy.functions.length>=8);
 for(const fn of policy.functions){
  for(let hour=0;hour<24;hour++){
   const shift=shiftForHour(policy,hour);const slot=fn.coverage[shift.id];
   assert.ok(slot,`${fn.id} has no slot for shift ${shift.id}`);
   assert.notEqual(slot.primary,slot.backup,`${fn.id} ${shift.id}`);
   for(const id of [slot.primary,slot.backup]){const op=policy.operators.find(o=>o.id===id);assert.ok(op&&op.availableForHandoff,`${fn.id} ${shift.id} ${id}`);}
  }
 }
 assert.equal(policy.maxActiveExecutors,1);
 assert.equal(policy.automaticDispatch,false);
});
test('night shift is led by an operator that can run unattended',()=>{
 for(const fn of policy.functions){const op=policy.operators.find(o=>o.id===fn.coverage.C.primary);assert.equal(op.unattended,true,fn.id);}
});
test('shifts follow Denver time and wrap past midnight',()=>{
 assert.equal(shiftForHour(policy,23).id,'C');assert.equal(shiftForHour(policy,3).id,'C');
 assert.equal(shiftForHour(policy,6).id,'A');assert.equal(shiftForHour(policy,14).id,'B');
 // 2026-12-23T09:30Z is 02:30 in Denver (UTC-7): night shift.
 const cover=onShift(policy,'billing',new Date('2026-12-23T09:30:00Z'));
 assert.equal(cover.shift.id,'C');assert.equal(cover.primary.id,'claude');
});
test('every reviewed card carries a configured function',()=>{
 const ids=new Set(policy.functions.map(f=>f.id));
 for(const card of board.cards) assert.ok(ids.has(card.function),`${card.key} -> ${card.function}`);
});
test('function packets route to the on-shift primary and gate the backup',()=>{
 const at=new Date('2026-12-23T16:00:00Z'); // 09:00 Denver, day shift
 const packet=buildOperatorPacket(policy,{functionId:'web',task:'DEV-011: prerender article HTML.',at});
 assert.match(packet,/Selected operator: Claude/);
 assert.match(packet,/Function: Websites and reader journeys \(web\)/);
 assert.match(packet,/primary Claude, backup GPT-6 Astra in Codex/);
 assert.throws(()=>buildOperatorPacket(policy,{functionId:'web',target:'astra',task:'next',at}),/prior executor/);
 assert.match(buildOperatorPacket(policy,{functionId:'web',target:'astra',task:'next',reason:'Claude session stopped',priorStopped:true,at}),/Selected operator: GPT-6 Astra/);
 const desk=buildOperatorPacket(policy,{functionId:'telecom',task:'next',at});
 assert.match(desk,/Selected operator: Grok Bot/);
 assert.throws(()=>buildOperatorPacket(policy,{functionId:'nope',task:'next'}),/configured function/);
});
