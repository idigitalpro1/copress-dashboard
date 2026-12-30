// Who may do what with saved lists. Deny by default: a signed-in SATCOM account with no role sees nothing.
// The role ids and their limits follow the existing County Ops access design, where only an admin
// imports or exports and a reviewer decides. Its preview mode, which made every visitor an admin, is not used.
export const ROLES = {
  list_admin: {
    label: 'List admin',
    capabilities: ['lists:view', 'lists:create', 'lists:import', 'lists:edit', 'lists:export', 'lists:hold', 'audit:view', 'access:view', 'access:manage'],
  },
  campaign_manager: { label: 'Campaign manager', capabilities: ['lists:view', 'lists:edit'] },
  operator: { label: 'Operator', capabilities: ['lists:view', 'lists:edit'] },
  compliance_reviewer: { label: 'Compliance reviewer', capabilities: ['lists:view', 'lists:hold', 'lists:release', 'audit:view'] },
  release_guardian: { label: 'Release guardian', capabilities: ['audit:view', 'access:view'] },
};
export const CAPABILITIES = [...new Set(Object.values(ROLES).flatMap(r => r.capabilities))];

export function parseOwners(value) {
  return new Set(String(value || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean));
}
/** Owners come from the host's settings only, never from the page or the database. */
export function resolveAccess(email, role, owners) {
  const id = String(email || '').trim().toLowerCase();
  if (id && owners.has(id)) return { email: id, role: 'owner', owner: true, capabilities: [...CAPABILITIES] };
  const known = id && Object.hasOwn(ROLES, role || '') ? role : null;
  return { email: id, role: known, owner: false, capabilities: known ? [...ROLES[known].capabilities] : [] };
}
