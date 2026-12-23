import { buildOperatorPacket, onShift } from './operator-routing.mjs';
document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click', async () => {
    const target = document.getElementById(button.dataset.copy);
    const status = document.getElementById('copy-result');
    try {
      if (!target.textContent.trim()) throw new Error('Prepare a prompt first.');
      await navigator.clipboard.writeText(target.textContent);
      button.textContent = 'Copied';
      status.textContent = 'Copied to clipboard. No agent was started.';
    } catch {
      status.textContent = 'Clipboard is unavailable. Select the displayed text to copy it manually.';
    }
  });
});
document.getElementById('check-health').addEventListener('click', async event => {
  const button = event.currentTarget;
  const status = document.getElementById('health-result');
  button.disabled = true;
  status.textContent = 'Checking the context service…';
  try {
    const response = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const data = await response.json();
    if (!response.ok || data.service !== 'satcom-operations' || data.scope !== 'public-read-only-context' || data.ok !== true) throw new Error('Unexpected service response');
    status.textContent = `Context service responding · ${new Date().toLocaleTimeString()} · ${data.version}. Upstream systems were not checked. Use an MCP client to verify tool calls.`;
  } catch {
    status.textContent = 'Context service check failed. No connection is confirmed; retry or inspect deployment logs.';
  } finally {
    button.disabled = false;
  }
});

let operatorPolicy;
const form = document.getElementById('operator-form');
const target = document.getElementById('operator-target');
const packet = document.getElementById('operator-packet');
const feedback = document.getElementById('operator-result');
form.addEventListener('input', () => { packet.textContent = ''; feedback.textContent = ''; });
const fnSelect = document.getElementById('operator-function');
async function loadPolicy() {
  if (!operatorPolicy) {
    const response = await fetch('/data/codex/context.json', {cache:'no-store', signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('Routing policy is unavailable.');
    operatorPolicy = (await response.json()).operatorPolicy;
  }
  return operatorPolicy;
}
function primaryFor(policy) {
  return fnSelect && fnSelect.value ? onShift(policy, fnSelect.value).primary.id : policy.primary;
}
// fromFunction: the Function picker changed (or the page loaded), so move the
// Operator to the on-shift primary. A manual Operator change keeps the choice.
async function syncRouting(fromFunction = false) {
  const shiftNote = document.getElementById('operator-shift');
  try {
    const policy = await loadPolicy();
    if (fnSelect && fnSelect.value) {
      const cover = onShift(policy, fnSelect.value);
      if (fromFunction === true) target.value = cover.primary.id;
      shiftNote.textContent = `On shift now: ${cover.shift.name} (${cover.shift.start} to ${cover.shift.end} ${policy.timezone || 'America/Denver'}). Primary ${cover.primary.name}, backup ${cover.backup.name}.`;
    } else if (shiftNote) shiftNote.textContent = '';
    document.getElementById('fallback-fields').hidden = target.value === primaryFor(policy);
  } catch (error) { if (shiftNote) shiftNote.textContent = error.message; }
  document.getElementById('prior-stopped').checked = false;
}
target.addEventListener('change', () => syncRouting(false));
if (fnSelect) fnSelect.addEventListener('change', () => syncRouting(true));
const routingReady = syncRouting(true);
form.addEventListener('submit', async event => {
  event.preventDefault(); packet.textContent = '';
  try {
    await routingReady;
    await loadPolicy();
    packet.textContent = buildOperatorPacket(operatorPolicy, {functionId: fnSelect ? fnSelect.value : '', target:target.value, task:document.getElementById('operator-task').value, reason:document.getElementById('fallback-reason').value, priorStopped:document.getElementById('prior-stopped').checked});
    feedback.textContent = 'Prompt prepared. Copy it into the selected model; no model was started.';
  } catch(error) { feedback.textContent = error.message; }
});
