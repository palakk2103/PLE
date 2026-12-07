// Labels for B2B RFQ conversations. The server sends `rfq.conversation`
// (see backend services/rfqConversation.service.js); these helpers turn it into text.

const ROLE_LABELS = {
  b2bAdmin: 'Company Admin',
  B2BAdmin: 'Company Admin',
  b2bEmployee: 'Company Employee',
  Employee: 'Company Employee',
  SuperAdmin: 'Super Admin',
  Vendor: 'Vendor',
};

/** "Ravi Kumar · Company Employee, Acme Ltd" */
export const senderLabel = (msg = {}) => {
  const role = msg.senderRole || ROLE_LABELS[msg.senderType] || msg.senderType || '';
  const org = msg.senderOrg && msg.senderOrg !== msg.senderName ? `, ${msg.senderOrg}` : '';
  return `${msg.senderName || 'Unknown'}${role ? ` · ${role}${org}` : ''}`;
};

/** Who the given viewer is talking to in the RFQ's main conversation. */
export const counterpartName = (rfq, viewer) => {
  const c = rfq?.conversation;
  if (!c) return viewer === 'vendor' ? 'PLE Super Admin' : 'Super Admin';
  if (viewer === 'vendor') return c.vendorInThread ? (rfq.companyName || 'Buyer') : 'PLE Super Admin';
  if (c.mode === 'vendor') return c.targetName || 'Vendor';
  if (c.mode === 'ple') return `${c.targetName || 'PLE'} (PLE)`;
  return 'PLE Super Admin';
};

/** "Acme Ltd ↔ Volt Supplies" (+ "· Super Admin" when the admin takes part). */
export const participantsLine = (rfq) =>
  (rfq?.conversation?.participants || []).map((p) => `${p.name} (${p.role})`).join('  ·  ');

/** "Raised by Meera Kapoor (Super Admin)". */
export const raisedByLine = (rfq) => {
  const i = rfq?.conversation?.initiatedBy;
  if (!i?.role) return '';
  return `${i.name || i.roleLabel}${i.roleLabel ? ` (${i.roleLabel})` : ''}`;
};
