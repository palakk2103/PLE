import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import api from "../utils/api";
import mockOrders from "../../data/orders";

const isMongoId = (value) => /^[a-fA-F0-9]{24}$/.test(String(value || ""));

const normalizeOrderItem = (item) => ({
  ...item,
  id: item?.id || item?.productId || item?._id,
  // Exact purchased line (Order.items[]._id) - used to reference this line in returns/invoices.
  orderItemId: item?.orderItemId || item?._id,
});

const normalizeVendorGroup = (group) => ({
  ...group,
  vendorId: String(group?.vendorId || ""),
  items: Array.isArray(group?.items) ? group.items.map(normalizeOrderItem) : [],
});

const normalizeOrder = (order) => {
  const id = order?.id || order?.orderId || order?._id;
  return {
    ...order,
    id,
    date: order?.date || order?.createdAt || new Date().toISOString(),
    userId: order?.userId || null,
    items: Array.isArray(order?.items)
      ? order.items.map(normalizeOrderItem)
      : [],
    vendorItems: Array.isArray(order?.vendorItems)
      ? order.vendorItems.map(normalizeVendorGroup)
      : [],
  };
};

const normalizePublicTrackingOrder = (order) =>
  normalizeOrder({
    ...order,
    id: order?.orderId || order?._id,
    date: order?.createdAt || order?.date,
    items: [],
    vendorItems: [],
  });

const buildIdempotencyKey = (payload, userId = null) => {
  const base = JSON.stringify({
    userId: userId || null,
    items: payload?.items || [],
    shippingAddress: payload?.shippingAddress || {},
    paymentMethod: payload?.paymentMethod || "",
    couponCode: payload?.couponCode || "",
    shippingOption: payload?.shippingOption || "standard",
  });

  let hash = 0;
  for (let i = 0; i < base.length; i += 1) {
    hash = (hash << 5) - hash + base.charCodeAt(i);
    hash |= 0;
  }
  const attemptNonce =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  return `ord-${Math.abs(hash)}-${payload?.items?.length || 0}-${attemptNonce}`;
};

export const useOrderStore = create(
  persist(
    (set, get) => ({
      orders: [],
      isLoading: false,
      hasFetched: false,
      lastError: null,
      orderPagination: { total: 0, page: 1, pages: 1, limit: 20 },

      // Create a new order
      createOrder: async (orderData) => {
        const items = Array.isArray(orderData?.items) ? orderData.items : [];
        if (items.length === 0) {
          throw new Error("Your cart is empty.");
        }

        const hasInvalidProductIds = items.some((item) => !isMongoId(item?.id));
        if (hasInvalidProductIds) {
          throw new Error(
            "Some cart items are outdated. Please refresh your cart and try again.",
          );
        }

        set({ isLoading: true, lastError: null });
        try {
          const payload = {
            items: orderData.items.map((item) => ({
              productId: item.id,
              quantity: Number(item.quantity || 1),
              price: Number(item.price || 0),
              variant: item.variant || undefined,
              // price negotiated in chat: server prices the line from this accepted offer
              proposalId: item.proposalId || undefined,
            })),
            shippingAddress: orderData.shippingAddress,
            paymentMethod: orderData.paymentMethod,
            couponCode: orderData.couponCode || undefined,
            shippingOption: orderData.shippingOption || "standard",
            loyaltyPointsToRedeem: orderData.loyaltyPointsToRedeem || undefined,
          };
          const idempotencyKey = buildIdempotencyKey(payload, orderData.userId);

          const response = await api.post("/user/orders", payload, {
            headers: {
              "x-idempotency-key": idempotencyKey,
            },
          });
          const data = response?.data ?? response;
          const createdOrderId = data?.orderId;

          if (!createdOrderId) {
            throw new Error("Invalid order creation response from server.");
          }

          const createdOrder = await get().fetchOrderById(createdOrderId);
          if (!createdOrder) {
            throw new Error(
              "Order created but could not be fetched. Please check your orders.",
            );
          }

          if (data?.razorpayOrder) {
            createdOrder.razorpayOrder = data.razorpayOrder;
          }

          set({ isLoading: false, lastError: null });
          return createdOrder;
        } catch (error) {
          set({
            isLoading: false,
            lastError: error?.message || "Failed to place order.",
          });
          throw error;
        }
      },

      fetchUserOrders: async (page = 1, limit = 20) => {
        set({ isLoading: true, lastError: null });
        try {
          const response = await api.get("/user/orders", {
            params: { page, limit },
          });
          const payload = response?.data ?? response;
          const list = Array.isArray(payload?.orders)
            ? payload.orders.map(normalizeOrder)
            : [];
          const pagination = {
            total: Number(payload?.total || 0),
            page: Number(payload?.page || page),
            pages: Number(payload?.pages || 1),
            limit: Number(limit),
          };

          set((state) => ({
            orders: page === 1 ? list : [...state.orders, ...list],
            hasFetched: true,
            isLoading: false,
            lastError: null,
            orderPagination: pagination,
          }));

          return { orders: list, pagination };
        } catch (error) {
          // Use mock data as fallback
          const list = mockOrders.map(normalizeOrder);
          const pagination = {
            total: list.length,
            page: 1,
            pages: 1,
            limit: limit,
          };
          
          set({
            orders: list,
            hasFetched: true,
            isLoading: false,
            lastError: null,
            orderPagination: pagination,
          });

          return { orders: list, pagination };
        }
      },

      fetchOrderById: async (orderId) => {
        try {
          const response = await api.get(`/user/orders/${orderId}`);
          const payload = response?.data ?? response;
          const normalized = normalizeOrder(payload);

          set((state) => ({
            orders: [
              normalized,
              ...state.orders.filter(
                (o) => String(o.id) !== String(normalized.id) && String(o.orderId) !== String(normalized.id),
              ),
            ],
            lastError: null,
          }));

          return normalized;
        } catch (error) {
          const existing = get().orders.find(
            (order) => String(order.id) === String(orderId) || String(order.orderId) === String(orderId),
          );
          if (existing) return existing;
          // Use mock data as fallback
          const mockOrder = mockOrders.find(o => String(o.id) === String(orderId));
          if (mockOrder) {
            const normalized = normalizeOrder(mockOrder);
            set((state) => ({
              orders: [
                normalized,
                ...state.orders.filter(
                  (o) => String(o.id) !== String(normalized.id),
                ),
              ],
              lastError: null,
            }));
            return normalized;
          }
          set({ lastError: error?.message || "Failed to fetch order." });
          return null;
        }
      },

      fetchPublicTrackingOrder: async (orderId) => {
        const existing = get().orders.find(
          (order) => String(order.id) === String(orderId),
        );
        if (existing) return existing;

        try {
          const response = await api.get(`/orders/track/${orderId}`);
          const payload = response?.data ?? response;
          const normalized = normalizePublicTrackingOrder(payload);

          set((state) => ({
            orders: [
              normalized,
              ...state.orders.filter(
                (o) => String(o.id) !== String(normalized.id),
              ),
            ],
            lastError: null,
          }));

          return normalized;
        } catch (error) {
          set({ lastError: error?.message || "Failed to track order." });
          return null;
        }
      },

      ensureHydrated: () => {
        const state = get();
        if (!state.hasFetched && !state.isLoading) {
          // getOrder()/getAllOrders() are called while components render; start the fetch after the
          // current render so the store update doesn't hit React's "setState during render" warning.
          setTimeout(() => {
            const s = get();
            if (!s.hasFetched && !s.isLoading) s.fetchUserOrders(1, 30).catch(() => null);
          }, 0);
        }
      },

      // Get a single order by ID
      getOrder: (orderId) => {
        get().ensureHydrated();
        const state = get();
        return state.orders.find(
          (order) => String(order.id) === String(orderId),
        );
      },

      // Get all orders for a user (or guest orders if userId is null)
      getAllOrders: (userId = null) => {
        get().ensureHydrated();
        const state = get();
        if (userId === null) {
          return state.orders.filter(
            (order) => order.userId === null || order.userId === undefined,
          );
        }
        return state.orders.filter(
          (order) => String(order.userId) === String(userId),
        );
      },

      // Get orders for a specific vendor
      getVendorOrders: (vendorId) => {
        const state = get();
        return state.orders.filter((order) => {
          if (!order.vendorItems) return false;
          return order.vendorItems.some(
            (vi) =>
              String(vi.vendorId) === String(vendorId) ||
              Number(vi.vendorId) === Number(vendorId),
          );
        });
      },

      // Get order items for a specific vendor from an order
      getVendorOrderItems: (orderId, vendorId) => {
        const order = get().getOrder(orderId);
        if (!order || !order.vendorItems) return null;

        const vendorItem = order.vendorItems.find(
          (vi) =>
            String(vi.vendorId) === String(vendorId) ||
            Number(vi.vendorId) === Number(vendorId),
        );
        return vendorItem || null;
      },

      // Update order status locally (used by non-user modules)
      updateOrderStatus: (orderId, newStatus) => {
        set((state) => ({
          orders: state.orders.map((order) =>
            String(order.id) === String(orderId)
              ? { ...order, status: newStatus }
              : order,
          ),
        }));
      },

      // Cancel an order
      cancelOrder: async (orderId, reason = "Cancelled by customer") => {
        const order = get().getOrder(orderId);
        if (!order) return false;

        try {
          await api.patch(`/user/orders/${orderId}/cancel`, { reason });
        } catch (error) {
          throw error;
        }

        set((state) => ({
          orders: state.orders.map((o) =>
            String(o.id) === String(orderId)
              ? {
                  ...o,
                  status: "cancelled",
                  cancelledAt: new Date().toISOString(),
                }
              : o,
          ),
        }));

        return true;
      },

      requestReturn: async (orderId, payload = {}) => {
        const body = {
          reason: String(payload?.reason || "").trim(),
          ...(payload?.vendorId ? { vendorId: payload.vendorId } : {}),
          ...(payload?.refundDestination ? { refundDestination: payload.refundDestination } : {}),
          ...(Array.isArray(payload?.items) ? { items: payload.items } : {}),
          ...(Array.isArray(payload?.images) ? { images: payload.images } : {}),
        };

        const response = await api.post(
          `/user/orders/${orderId}/returns`,
          body,
        );
        const data = response?.data ?? response;
        return data;
      },

      fetchUserReturns: async (page = 1, limit = 20, status = "all") => {
        const response = await api.get("/user/returns", {
          params: { page, limit, status },
        });
        const payload = response?.data ?? response;
        return payload?.returnRequests || [];
      },

      resetOrders: () => {
        set({
          orders: [],
          hasFetched: false,
          lastError: null,
          orderPagination: { total: 0, page: 1, pages: 1, limit: 20 },
        });
      },
    }),
    {
      name: "order-storage",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
