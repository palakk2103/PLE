/**
 * Renders the screens changed for the client QA report and presses the new controls. Device modules
 * and the server are faked, so this checks the screen code, not how it looks on a phone.
 */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockApi = { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() };

const mockHost = (name) => ({ children, ...props }) => require('react').createElement(name, props, children);
// Any action a screen asks for that is not listed resolves to nothing.
const mockStore = (values) => {
  const state = new Proxy(values, { get: (target, key) => (key in target ? target[key] : /^(fetch|ensure|load|sync|mark|reset|set|clear)/.test(String(key)) ? async () => null : undefined) });
  return Object.assign((select) => (select ? select(state) : state), { getState: () => state });
};
const mockItem = { id: 'p1', name: 'Desk Lamp', price: 500, quantity: 1, vendorId: 'v1', vendorName: 'Delhi Gadgets' };
const mockModule = (names) => Object.fromEntries(names.map((n) => [n, mockHost(n)]));

jest.mock('lucide-react-native', () => new Proxy({}, { get: (_, name) => (name === '__esModule' ? false : () => null) }));
jest.mock('react-native-keyboard-controller', () => ({ KeyboardAvoidingView: mockHost('KeyboardAvoidingView'), KeyboardAwareScrollView: mockHost('KeyboardAwareScrollView') }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn() }));
jest.mock('../src/shims/toast', () => ({ __esModule: true, default: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock('../src/router', () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ threadId: 't1' }),
  useLocation: () => ({ pathname: '/checkout', state: null }),
  useSearchParams: () => [new URLSearchParams('tab=personal'), jest.fn()],
}));
jest.mock('../src/shared/utils/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../src/shared/utils/socket', () => ({ __esModule: true, default: { getSocket: () => null, connect: jest.fn(), joinRoom: jest.fn(), leaveRoom: jest.fn(), on: jest.fn(), off: jest.fn(), emit: jest.fn(), socket: null } }));
jest.mock('../src/shared/hooks/useChatReceipts', () => ({ useChatReceipts: () => {} }));
jest.mock('../src/shared/components/Chat/MessageTicks', () => () => null);
jest.mock('../src/kit/web', () => ({ Screen: mockHost('Screen'), Img: mockHost('Img'), Checkbox: mockHost('Checkbox'), imageUri: (x) => x }));
jest.mock('../src/kit/Spinner', () => ({ Spinner: () => null }));
jest.mock('../src/kit/BottomSheet', () => ({ BottomSheet: ({ isOpen, visible, open, children }) => (isOpen || visible || open ? children : null) }));
jest.mock('../src/kit/ActionSheet', () => ({ ActionSheet: () => null }));
jest.mock('../src/kit/form', () => mockModule(['Select', 'TextField', 'FormInput']));
jest.mock('../src/kit/DateInput', () => ({ DateInput: () => null }));

const mockUser = { id: 'u1', _id: 'u1', name: 'Test Buyer', email: 'buyer@example.com', phone: '9000000031', role: 'customer' };
const mockNoop = jest.fn(async () => null);
jest.mock('../src/shared/store/authStore', () => ({ useAuthStore: mockStore({ user: mockUser, isAuthenticated: true, isLoading: false, updateProfile: jest.fn(), changePassword: jest.fn(), requestPasswordOtp: jest.fn(), verifyProfileOtp: jest.fn(), resendProfileOtp: jest.fn(), uploadProfileAvatar: jest.fn(), fetchProfile: jest.fn(async () => null) }) }));
jest.mock('../src/shared/store/useStore', () => ({ useCartStore: Object.assign(mockStore({ items: [mockItem], getTotal: () => 500, getItemsByVendor: () => [{ vendorId: 'v1', vendorName: 'Delhi Gadgets', items: [mockItem], subtotal: 500 }], clearCart: jest.fn(), getItemCount: () => 0 }), { setState: jest.fn() }) }));
jest.mock('../src/shared/store/addressStore', () => ({ useAddressStore: mockStore({ addresses: [], getDefaultAddress: () => null, fetchAddresses: mockNoop, addAddress: mockNoop, updateAddress: mockNoop }) }));
jest.mock('../src/shared/store/walletStore', () => ({ useWalletStore: mockStore({ balance: 0, fetchWallet: mockNoop }) }));
jest.mock('../src/shared/store/orderStore', () => ({ useOrderStore: mockStore({ createOrder: mockNoop, orders: [], fetchUserOrders: mockNoop }) }));
jest.mock('../src/shared/store/loyaltyStore', () => ({ useLoyaltyStore: mockStore({ balance: 0, config: null, pointsBalance: 0, fetchBalance: mockNoop, fetchConfig: mockNoop, validateRedemption: mockNoop }) }));
jest.mock('../src/shared/store/wishlistStore', () => ({ useWishlistStore: mockStore({ items: [], getItemCount: () => 0, fetchWishlist: mockNoop }) }));
jest.mock('../src/modules/B2BAdmin/store/b2bAdminStore', () => ({ useB2BAdminStore: mockStore({ user: null, isAuthenticated: false }) }));
jest.mock('../src/modules/UserApp/store/userNotificationStore', () => ({ useUserNotificationStore: mockStore({ unreadCount: 0, fetchNotifications: mockNoop }) }));
jest.mock('../src/modules/UserApp/hooks/useBusinessBuyer', () => ({ useBusinessBuyer: () => ({ isBusiness: false, getPriceFor: () => 0 }) }));
jest.mock('../src/services/payments', () => ({ openRazorpayCheckout: jest.fn() }));
jest.mock('../src/shared/utils/userLogout', () => ({ performUserLogout: jest.fn() }));
jest.mock('../src/user/shop/CheckoutParts', () => mockModule(['CheckoutSteps', 'OrderSummary', 'CompanyPoSelector', 'AddressListModal', 'AddressFormModal']));
jest.mock('../src/user/account/ProfileParts', () => mockModule(['OTPVerificationModal', 'PasswordStrengthMeter', 'B2BBusinessBadge', 'B2BBusinessDashboard', 'MyProductEnquiries']));
jest.mock('../src/user/account/MyCoupons', () => ({ MyCoupons: () => null }));

// Every visible string on the rendered screen.
const textOf = (node) => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  return textOf(node.children);
};
const mockMounted = [];
const render = async (element) => {
  let tree;
  await act(async () => { tree = ReactTestRenderer.create(element); });
  await act(async () => {});
  mockMounted.push(tree);
  return { tree, text: () => textOf(tree.toJSON()) };
};
const pressable = (tree, label) => tree.root.findAll((n) => typeof n.props.onPress === 'function' && textOf(n.props.children?.props?.children ?? '') === label)[0];
const serve = ({ deletionStatus = 'NONE', messages = [] } = {}) => mockApi.get.mockImplementation(async (url) => {
  if (url.includes('account-deletion-request/status')) return { data: { deletionStatus, request: deletionStatus === 'PENDING' ? { status: 'PENDING', reason: 'Testing', createdAt: '2026-12-14T00:00:00Z' } : null } };
  if (url.endsWith('/messages')) return { data: messages };
  if (url.endsWith('/proposal')) return { data: null };
  if (url.includes('/chat/vendor/threads')) return { data: [{ _id: 't1', id: 't1', status: 'open', vendorId: { storeName: 'Delhi Gadgets' } }] };
  return { data: null };
});

jest.setTimeout(90000);
// Screens start timers and animations; take them down before the next test.
afterEach(async () => { await act(async () => { mockMounted.splice(0).forEach((tree) => tree.unmount()); }); });
beforeEach(() => { jest.clearAllMocks(); serve(); mockApi.patch.mockResolvedValue({}); mockApi.post.mockResolvedValue({}); });

test('checkout notice appears only while a deletion request is pending', async () => {
  const Notice = require('../src/shared/components/PendingDeletionNotice').default;
  expect((await render(<Notice />)).text()).toBe('');
  serve({ deletionStatus: 'PENDING' });
  const { tree, text } = await render(<Notice />);
  expect(text()).toContain('you cannot place new orders');
  await act(async () => { tree.root.findAll((n) => typeof n.props.onPress === 'function')[0].props.onPress(); });
  expect(mockNavigate).toHaveBeenCalledWith('/profile');
});

test('checkout screen shows the notice', async () => {
  serve({ deletionStatus: 'PENDING' });
  const Checkout = require('../src/user/shop/Checkout');
  const Screen = Checkout.default || Checkout.Checkout;
  expect((await render(<Screen />)).text()).toContain('you cannot place new orders');
});

test('profile shows the pending request and the new wording', async () => {
  serve({ deletionStatus: 'PENDING' });
  const Profile = require('../src/user/account/Profile');
  const Screen = Profile.default || Profile.Profile;
  const { text } = await render(<Screen />);
  expect(text()).toContain('You can still sign in and browse, but you cannot place new orders while it is under review.');
  expect(text()).toContain('Edit Profile');
});

test('Transaction Box explains the four steps to the buyer', async () => {
  const TransactionBox = require('../src/shared/components/TransactionBox').default;
  const { text } = await render(<TransactionBox proposal={null} />);
  expect(text()).toContain('No Active Proposal');
  ['Agree the product', 'seller sends a proposal', 'accept or decline', 'official checkout'].forEach((s) => expect(text()).toContain(s));
});

test('empty chat offers questions, and picking one fills the message box', async () => {
  const Chat = require('../src/user/support/CustomerVendorChat');
  const Screen = Chat.default || Chat.CustomerVendorChat;
  const { tree, text } = await render(<Screen />);
  expect(text()).toContain('Start the conversation');
  expect(text()).toContain('Proposal');
  await act(async () => { pressable(tree, 'Is this item in stock?').props.onPress(); });
  expect(tree.root.findByType(require('react-native').TextInput).props.value).toBe('Is this item in stock?');
});

test('chat with messages has no starter panel', async () => {
  serve({ messages: [{ id: 'm1', sender: 'customer', message: 'Hello', time: '2026-12-14T00:00:00Z' }] });
  const Chat = require('../src/user/support/CustomerVendorChat');
  const Screen = Chat.default || Chat.CustomerVendorChat;
  const { text } = await render(<Screen />);
  expect(text()).toContain('Hello');
  expect(text()).not.toContain('Start the conversation');
});
