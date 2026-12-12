import { validateZip } from '../../shared/utils/pincode';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { useForm } from 'react-hook-form';
import { MapPin, Edit, Trash2, Plus, ArrowLeft } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { FormInput } from '../../kit/form';
import { useAddressStore } from '../../shared/store/addressStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';

const EMPTY = { name: '', fullName: '', phone: '', address: '', city: '', state: '', zipCode: '', country: '' };

/** Port of UserApp/pages/Addresses.jsx (the web's centred modal form is a bottom sheet here). */
export function Addresses() {
  const navigate = useNavigate();
  const isCustomerAuth = useAuthStore((s) => s.isAuthenticated);
  const isB2BAuth = useB2BAdminStore((s) => s.isAuthenticated);
  const isAuthenticated = isCustomerAuth || isB2BAuth;
  const { addresses, addAddress, updateAddress, deleteAddress, setDefaultAddress, fetchAddresses, isLoading } = useAddressStore();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const { control, handleSubmit, reset, formState: { errors } } = useForm({ defaultValues: EMPTY });

  useEffect(() => { if (isAuthenticated) fetchAddresses().catch(() => null); }, [isAuthenticated, fetchAddresses]);

  const onSubmit = async (data) => {
    setSaving(true);
    try {
      if (editing) { await updateAddress(editing.id, data); toast.success('Address updated successfully!'); }
      else { await addAddress(data); toast.success('Address added successfully!'); }
      close();
    } catch (error) {
      toast.error(error?.message || 'Failed to save address');
    } finally { setSaving(false); }
  };
  const openNew = () => { setEditing(null); reset(EMPTY); setFormOpen(true); };
  const openEdit = (a) => { setEditing(a); reset({ ...EMPTY, ...a }); setFormOpen(true); };
  const close = () => { reset(EMPTY); setFormOpen(false); setEditing(null); };
  const handleDelete = (id) => {
    Alert.alert('Delete address', 'Are you sure you want to delete this address?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try { await deleteAddress(id); toast.success('Address deleted successfully!'); } catch (e) { toast.error(e?.message || 'Failed to delete address'); }
      } },
    ]);
  };
  const makeDefault = async (id) => {
    try { await setDefaultAddress(id); toast.success('Default address updated'); } catch (e) { toast.error(e?.message || 'Failed to set default address'); }
  };

  const renderItem = ({ item: a }) => (
    <View className="rounded-2xl p-4 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 mb-3">
      <View className="flex-row items-start gap-3 mb-3">
        <MapPin size={20} color="#7B0A0A" />
        <View className="flex-1">
          <View className="flex-row items-center gap-2 mb-1">
            <Text className="font-bold text-gray-800 dark:text-white text-base">{a.name}</Text>
            {a.isDefault ? <View className="px-2 py-0.5 bg-red-50 rounded"><Text className="text-[#7B0A0A] text-xs font-semibold">Default</Text></View> : null}
          </View>
          <Text className="text-sm text-gray-600 mb-1">{a.fullName}</Text>
          <Text className="text-sm text-gray-600 mb-1">{a.address}</Text>
          <Text className="text-sm text-gray-600">{a.city}, {a.state} {a.zipCode}</Text>
          <Text className="text-sm text-gray-600">{a.country}</Text>
          <Text className="text-sm text-gray-600 mt-1">Phone: {a.phone}</Text>
        </View>
      </View>
      <View className="flex-row gap-2 pt-3 border-t border-gray-200 dark:border-zinc-800">
        {!a.isDefault ? (
          <Pressable onPress={() => makeDefault(a.id)} className="flex-1 py-2 bg-gray-100 rounded-xl items-center"><Text className="text-gray-700 font-semibold text-sm">Set as Default</Text></Pressable>
        ) : <View className="flex-1" />}
        <Pressable onPress={() => openEdit(a)} className="p-2 bg-red-50 rounded-xl" accessibilityLabel="Edit address"><Edit size={16} color="#7B0A0A" /></Pressable>
        <Pressable onPress={() => handleDelete(a.id)} className="p-2 bg-red-50 rounded-xl" accessibilityLabel="Delete address"><Trash2 size={16} color="#DC2626" /></Pressable>
      </View>
    </View>
  );

  const req = (m) => ({ required: m });
  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <Text className="text-xl font-bold text-gray-800 dark:text-white flex-1">Saved Addresses</Text>
        <Pressable onPress={openNew} className="flex-row items-center gap-1.5 px-3 py-2 bg-[#7B0A0A] rounded-xl" accessibilityLabel="Add new address"><Plus size={18} color="#FFFFFF" /><Text className="text-white text-sm font-semibold">Add New Address</Text></Pressable>
      </View>
      <FlatList
        data={addresses}
        keyExtractor={(a) => String(a.id)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListEmptyComponent={isLoading ? <Text className="text-center text-gray-600 py-12">Loading addresses...</Text> : (
          <View className="items-center py-12">
            <MapPin size={60} color="#D1D5DB" />
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2 mt-4">No addresses saved</Text>
            <Text className="text-gray-600 mb-6">Add your first address to get started</Text>
            <Pressable onPress={openNew} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Add Address</Text></Pressable>
          </View>
        )}
      />

      <BottomSheet
        open={formOpen}
        onClose={close}
        title={editing ? 'Edit Address' : 'Add New Address'}
        footer={(
          <View className="flex-row gap-3">
            <Pressable onPress={handleSubmit(onSubmit)} disabled={saving} className={`flex-1 bg-[#7B0A0A] py-3 rounded-xl items-center ${saving ? 'opacity-60' : ''}`}>
              <Text className="text-white font-semibold">{saving ? 'Saving...' : editing ? 'Update Address' : 'Add Address'}</Text>
            </Pressable>
            <Pressable onPress={close} className="px-6 py-3 bg-gray-100 rounded-xl"><Text className="text-gray-700 font-semibold">Cancel</Text></Pressable>
          </View>
        )}
      >
        <View className="gap-4">
          <FormInput control={control} name="name" rules={req('Address label is required')} label="Address Label" placeholder="Home, Work, etc." error={errors.name} />
          <FormInput control={control} name="fullName" rules={req('Full name is required')} label="Full Name" error={errors.fullName} autoComplete="name" />
          <FormInput control={control} name="phone" rules={req('Phone number is required')} label="Phone Number" keyboardType="phone-pad" error={errors.phone} />
          <FormInput control={control} name="address" rules={req('Address is required')} label="Street Address" error={errors.address} />
          <View className="flex-row gap-3">
            <FormInput className="flex-1" control={control} name="city" rules={req('City is required')} label="City" error={errors.city} />
            <FormInput className="flex-1" control={control} name="state" rules={req('State is required')} label="State" error={errors.state} />
          </View>
          <View className="flex-row gap-3">
            <FormInput className="flex-1" control={control} name="zipCode" rules={{ ...req('Zip code is required'), validate: validateZip }} label="Zip Code" keyboardType="number-pad" error={errors.zipCode} />
            <FormInput className="flex-1" control={control} name="country" rules={req('Country is required')} label="Country" error={errors.country} />
          </View>
        </View>
      </BottomSheet>
    </Screen>
  );
}

export default Addresses;
