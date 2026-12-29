import { useOrderStore } from '../store/orderStore';
import { useReturnStore } from '../store/returnStore';

/** Orders and returns carry the buyer's name, phone and address: nothing of them may outlive the session. */
export const clearPrivateShopData = () => {
  try { useOrderStore.getState().resetOrders(); } catch (e) {}
  try { useReturnStore.setState({ returnRequests: [] }); } catch (e) {}
  ['order-storage', 'app-return-requests'].forEach((key) => {
    try { localStorage.removeItem(key); } catch (e) {}
    try { sessionStorage.removeItem(key); } catch (e) {}
  });
};
