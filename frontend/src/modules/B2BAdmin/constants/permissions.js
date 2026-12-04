// Mirrors backend/src/services/b2bPermissions.service.js (the server is the source of truth).
export const EMPLOYEE_PERMISSIONS = [
  { key: 'purchasing', label: 'Purchasing', description: 'Place orders and check out with the company wallet' },
  { key: 'rfq', label: 'RFQs & Quotations', description: 'Create RFQs, review quotations and use RFQ discussions' },
  { key: 'sourceNow', label: 'Source Now', description: 'Raise Source Now product requests' },
  { key: 'shopChats', label: 'Shop Chats', description: 'Chat with vendors' },
  { key: 'walletRequests', label: 'Wallet Requests', description: 'Ask the company admin for wallet top-ups' },
  { key: 'supportDesk', label: 'Support Desk', description: 'Open and reply to support tickets' },
];

export const allPermissionsOn = () =>
  Object.fromEntries(EMPLOYEE_PERMISSIONS.map((p) => [p.key, true]));

export const normalizePermissions = (perms) =>
  Object.fromEntries(EMPLOYEE_PERMISSIONS.map((p) => [p.key, perms?.[p.key] !== false]));
