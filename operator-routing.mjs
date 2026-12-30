// Pure task-packet builder; no model dispatch, filesystem or network side effects.

// Hour (0-23) in the roster's time zone for a given instant.
export function rosterHour(policy, at = new Date()) {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: policy.timezone || 'America/Denver', hour: 'numeric', hourCycle: 'h23' }).format(at);
  return Number(hour) % 24;
}

const minutes = value => { const [h, m] = String(value).split(':').map(Number); return h * 60 + (m || 0); };

// The shift that covers an hour; shifts may wrap past midnight (22:00 to 06:00).
export function shiftForHour(policy, hour) {
  const point = (Number(hour) % 24) * 60;
  const shift = (policy.shifts || []).find(({ start, end }) => {
    const from = minutes(start), to = minutes(end);
    return from < to ? point >= from && point < to : point >= from || point < to;
  });
  if (!shift) throw new Error('No shift covers hour ' + hour + '.');
  return shift;
}

// Who covers a function at an instant: { function, shift, primary, backup } with operator records.
export function onShift(policy, functionId, at = new Date()) {
  const fn = (policy.functions || []).find(item => item.id === functionId);
  if (!fn) throw new Error('Select a configured function.');
  const shift = shiftForHour(policy, rosterHour(policy, at));
  const slot = fn.coverage[shift.id];
  const find = id => policy.operators.find(item => item.id === id);
  return { function: fn, shift, primary: find(slot.primary), backup: find(slot.backup) };
}

export function buildOperatorPacket(policy, { target, task = '', reason = '', priorStopped = false, functionId = '', at = new Date() } = {}) {
  const cover = functionId ? onShift(policy, functionId, at) : null;
  const primaryId = cover ? cover.primary.id : policy.primary;
  if (!target) target = primaryId;
  const operator = policy.operators.find(item => item.id === target);
  if (!operator) throw new Error('Select a configured operator.');
  if (!operator.availableForHandoff) throw new Error(operator.name + ' is blocked. ' + operator.next);
  if (!task.trim()) throw new Error('Add a task ID, recommendation or next action.');
  if (task.length > 12000) throw new Error('Keep the task packet below 12,000 characters.');
  if (target !== primaryId && (!priorStopped || !reason.trim())) throw new Error('Record the fallback reason and confirm the prior executor has stopped.');
  const routing = cover
    ? ['Function: ' + cover.function.name + ' (' + cover.function.id + '). Desk lanes: ' + cover.function.lanes.join(', ') + '.',
       'On shift ' + cover.shift.id + ' ' + cover.shift.name + ' (' + cover.shift.start + ' to ' + cover.shift.end + ' ' + (policy.timezone || 'America/Denver') + '): primary ' + cover.primary.name + ', backup ' + cover.backup.name + '.',
       'Roster: ' + (policy.rosterSource || 'codex docs/ops/satcom-function-roster.yaml') + '.']
    : ['Primary: GPT-6 Astra in Codex. Fallback order: ' + policy.fallbackOrder.map(id => policy.operators.find(x => x.id === id).name).join(' → ')];
  return [
    'SATCOM direct development handoff',
    'Selected operator: ' + operator.name + (operator.model ? ' (' + operator.model + ')' : ''),
    ...routing,
    'Kanban: https://satcom.conews.press/kanban',
    'Context and prompts: https://satcom.conews.press/codex',
    'Read-only MCP: https://satcom.conews.press/mcp — use satcom_board with one project and a small limit.',
    'Follow Astra recommendations recorded on the relevant card. Preserve its completed work, evidence and remaining next action.',
    'Mission control is under development; direct prompts are the primary workflow for both site GUI and content, including activity and town sites.',
    'Work directly. Do not delegate or spawn agents. One active executor at a time. A copied packet is not proof of execution.',
    'Execute only the current publisher-authorized scope. PDF-to-WordPress refactoring remains audit-only until its sequence is approved; no CMS browser automation.',
    'Partners in the Community is the primary advertising and sponsorship platform. Preserve editorial provenance and unique, credited imagery.',
    'Keep context small, preserve unrelated changes, verify the result and record the exact outcome or blocker on the card. Do not expose secrets.',
    target !== primaryId ? 'Fallback reason: ' + reason.trim() + '\nPrior executor: operator confirmed stopped.' : (cover ? 'On-shift primary selected.' : 'Primary route selected.'),
    '', 'Task / Astra recommendation / completed work / next action:', task.trim()
  ].join('\n');
}
