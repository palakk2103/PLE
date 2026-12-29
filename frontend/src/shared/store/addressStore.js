import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api from '../utils/api';

const normalizeAddress = (address) => ({
  ...address,
  id: address?.id || address?._id,
});
const normalizePhone = (value) => String(value || '').replace(/\D/g, '').slice(-10);
const normalizeText = (value) => String(value ?? '').trim();
// The server's own words ("Address must be at least 5 characters"), for the caller to show.
const saveError = (error, fallback) => new Error(error?.response?.data?.message || fallback);
const quiet = { skipErrorToast: true }; // callers show the error themselves

export const useAddressStore = create(
  persist(
    (set, get) => ({
      addresses: [],
      isLoading: false,
      hasFetched: false,

      fetchAddresses: async () => {
        set({ isLoading: true });
        try {
          const response = await api.get('/user/addresses');
          const payload = response?.data ?? response;
          const list = Array.isArray(payload)
            ? payload.map(normalizeAddress)
            : [];
          set({ addresses: list, isLoading: false, hasFetched: true });
          return list;
        } catch (error) {
          console.warn("Backend fetch addresses failed, keeping local persisted addresses:", error);
          set({ isLoading: false, hasFetched: true });
          return get().addresses;
        }
      },

      // Add a new address
      addAddress: async (address) => {
        set({ isLoading: true });
        const payload = {
          name: normalizeText(address?.name),
          fullName: normalizeText(address?.fullName),
          phone: normalizePhone(address?.phone),
          address: normalizeText(address?.address),
          city: normalizeText(address?.city),
          state: normalizeText(address?.state),
          zipCode: normalizeText(address?.zipCode),
          country: normalizeText(address?.country),
          isDefault: get().addresses.length === 0 || Boolean(address?.isDefault),
        };

        try {
          const response = await api.post('/user/addresses', payload, quiet);
          const created = normalizeAddress(response?.data ?? response);

          set((curr) => ({
            addresses: payload.isDefault
              ? [...curr.addresses.map((addr) => ({ ...addr, isDefault: false })), created]
              : [...curr.addresses, created],
            isLoading: false,
          }));

          return created;
        } catch (error) {
          set({ isLoading: false });
          throw saveError(error, 'Could not save the address. Please try again.');
        }
      },

      // Update an existing address
      updateAddress: async (id, updatedAddress) => {
        set({ isLoading: true });
        // Older versions kept addresses the server had refused under a local_ id: saving one now creates it.
        if (String(id).startsWith('local_')) {
          const existing = get().addresses.find((addr) => String(addr.id) === String(id));
          const created = await get().addAddress({ ...existing, ...updatedAddress });
          set((state) => ({ addresses: state.addresses.filter((addr) => String(addr.id) !== String(id)) }));
          return created;
        }

        try {
          const payload = {
            ...updatedAddress,
            ...(updatedAddress?.name !== undefined ? { name: normalizeText(updatedAddress?.name) } : {}),
            ...(updatedAddress?.fullName !== undefined ? { fullName: normalizeText(updatedAddress?.fullName) } : {}),
            ...(updatedAddress?.phone !== undefined ? { phone: normalizePhone(updatedAddress?.phone) } : {}),
            ...(updatedAddress?.address !== undefined ? { address: normalizeText(updatedAddress?.address) } : {}),
            ...(updatedAddress?.city !== undefined ? { city: normalizeText(updatedAddress?.city) } : {}),
            ...(updatedAddress?.state !== undefined ? { state: normalizeText(updatedAddress?.state) } : {}),
            ...(updatedAddress?.zipCode !== undefined ? { zipCode: normalizeText(updatedAddress?.zipCode) } : {}),
            ...(updatedAddress?.country !== undefined ? { country: normalizeText(updatedAddress?.country) } : {}),
          };
          const response = await api.put(`/user/addresses/${id}`, payload, quiet);
          const updated = normalizeAddress(response?.data ?? response);

          set((state) => ({
            addresses: state.addresses.map((addr) =>
              String(addr.id) === String(id)
                ? updated
                : updated.isDefault
                  ? { ...addr, isDefault: false }
                  : addr
            ),
            isLoading: false,
          }));
          return updated;
        } catch (error) {
          set({ isLoading: false });
          throw saveError(error, 'Could not update the address. Please try again.');
        }
      },

      // Delete an address
      deleteAddress: async (id) => {
        set({ isLoading: true });
        const isLocalOnly = String(id).startsWith('local_');

        try {
          if (!isLocalOnly) {
            await api.delete(`/user/addresses/${id}`, quiet);
          }
        } catch (error) {
          // Already gone on the server is as good as deleted.
          if (error?.response?.status !== 404) {
            set({ isLoading: false });
            throw saveError(error, 'Could not delete the address. Please try again.');
          }
        }

        const deletedId = String(id);
        set((state) => {
          const remaining = state.addresses.filter((addr) => String(addr.id) !== deletedId);
          const deletedAddress = state.addresses.find((addr) => String(addr.id) === deletedId);
          if (deletedAddress?.isDefault && remaining.length > 0) {
            const promoted = [...remaining].sort((a, b) => {
              const aTs = new Date(a?.createdAt || 0).getTime();
              const bTs = new Date(b?.createdAt || 0).getTime();
              return bTs - aTs;
            })[0];
            const promotedId = String(promoted?.id || '');
            return {
              addresses: remaining.map((addr) => ({
                ...addr,
                isDefault: String(addr.id) === promotedId,
              })),
              isLoading: false,
            };
          }
          return {
            addresses: remaining,
            isLoading: false,
          };
        });
        return true;
      },

      // Set default address
      setDefaultAddress: async (id) => {
        set({ isLoading: true });
        const isLocalOnly = String(id).startsWith('local_');

        try {
          if (isLocalOnly) {
            set((state) => ({
              addresses: state.addresses.map((addr) => ({ ...addr, isDefault: String(addr.id) === String(id) })),
              isLoading: false,
            }));
            return get().addresses.find((addr) => String(addr.id) === String(id));
          }
          const response = await api.patch(`/user/addresses/${id}/default`, undefined, quiet);
          const updated = normalizeAddress(response?.data ?? response);

          set((state) => ({
            addresses: state.addresses.map((addr) => ({
              ...addr,
              isDefault: String(addr.id) === String(updated.id),
            })),
            isLoading: false,
          }));
          return updated;
        } catch (error) {
          set({ isLoading: false });
          throw saveError(error, 'Could not change the default address. Please try again.');
        }
      },

      // Get default address
      getDefaultAddress: () => {
        const state = get();
        return state.addresses.find((addr) => addr.isDefault) || state.addresses[0] || null;
      },

      // Get all addresses
      getAddresses: () => {
        const state = get();
        return state.addresses;
      },

      resetAddresses: () => {
        set({ addresses: [], hasFetched: false });
      },
    }),
    {
      name: 'address-storage',
      storage: createJSONStorage(() => localStorage),
    }
  )
);

