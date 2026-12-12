import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useForm } from 'react-hook-form';
import LinearGradient from 'react-native-linear-gradient';
import { MapPin, Edit, Trash2, Plus, Check, ArrowLeft, ChevronRight, Navigation } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { FormInput } from '../../kit/form';
import { useAddressStore } from '../../shared/store/addressStore';
import { useLocationStore } from '../../shared/store/locationStore';

const EMPTY = { name: '', fullName: '', phone: '', address: '', city: '', state: '', zipCode: '', country: 'India' };

/**
 * Port of UserApp/components/Mobile/AddressBottomSheet.jsx: pick the delivery
 * address (or use GPS), and add / edit / delete saved addresses inline.
 */
export function AddressBottomSheet({ isOpen, onClose }) {
  const { addresses, addAddress, updateAddress, deleteAddress, setDefaultAddress, fetchAddresses, isLoading } = useAddressStore();
  const { currentLocation, isDetecting, detectCurrentLocation } = useLocationStore();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const { control, handleSubmit, reset, setValue, formState: { errors } } = useForm({ defaultValues: EMPTY });

  useEffect(() => {
    if (isOpen) fetchAddresses().catch(() => null);
  }, [isOpen, fetchAddresses]);

  const handleUseCurrentLocation = async () => {
    try {
      const loc = await detectCurrentLocation({ enableHighAccuracy: true });
      const display = [loc.area, loc.city].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
      toast.success(`Location detected: ${display || 'Current Location'}`);
      onClose();
    } catch (error) {
      toast.error(error?.message || 'Could not fetch current location.');
    }
  };

  const handleAutofillCurrentLocation = async () => {
    try {
      const loc = await detectCurrentLocation({ enableHighAccuracy: true });
      ['address', 'city', 'state', 'zipCode', 'country'].forEach((k) => { if (loc[k]) setValue(k, loc[k], { shouldValidate: true }); });
      if (!editingAddress) setValue('name', loc.area || 'Home', { shouldValidate: true });
      toast.success('Exact address auto-filled from GPS!');
    } catch (error) {
      toast.error(error?.message || 'Failed to fetch GPS coordinates.');
    }
  };

  const resetForm = () => {
    reset(EMPTY);
    setIsFormOpen(false);
    setEditingAddress(null);
  };

  const onSubmit = async (data) => {
    try {
      if (editingAddress) {
        await updateAddress(editingAddress.id || editingAddress._id, data);
        toast.success('Address updated successfully!');
      } else {
        await addAddress(data);
        toast.success('Address added successfully!');
      }
      resetForm();
    } catch (error) {
      toast.error(error?.message || 'Failed to save address');
    }
  };

  const handleEdit = (address) => {
    setEditingAddress(address);
    reset({ ...EMPTY, ...address });
    setIsFormOpen(true);
  };

  const handleDelete = (id) => {
    Alert.alert('Delete address', 'Are you sure you want to delete this address?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteAddress(id);
            toast.success('Address deleted successfully!');
          } catch (error) {
            toast.error(error?.message || 'Failed to delete address');
          }
        },
      },
    ]);
  };

  const selectAddress = async (id) => {
    try {
      await setDefaultAddress(id);
      toast.success('Address updated successfully!');
      onClose();
    } catch (error) {
      toast.error(error?.message || 'Failed to update location');
    }
  };

  const field = (name, label, placeholder, rules, extra = {}) => (
    <FormInput control={control} name={name} label={label} placeholder={placeholder} rules={rules} error={errors[name]} {...extra} />
  );

  return (
    <BottomSheet open={isOpen} onClose={onClose} hideClose>
      {isFormOpen ? (
        <View>
          <View className="flex-row items-center gap-3 mb-4">
            <Pressable onPress={resetForm} className="p-2 rounded-full"><ArrowLeft size={20} color="#4B5563" /></Pressable>
            <Text className="text-lg font-extrabold text-gray-800 dark:text-gray-100">{editingAddress ? 'Edit Address' : 'Add Address'}</Text>
          </View>
          <Pressable onPress={handleAutofillCurrentLocation} disabled={isDetecting}
            className={`w-full mb-4 py-2.5 px-4 bg-rose-50 border border-dashed border-[#AE020B]/40 rounded-xl flex-row items-center justify-center gap-2 ${isDetecting ? 'opacity-50' : ''}`}>
            {isDetecting ? <Spinner size={14} color="#AE020B" /> : <Navigation size={15} color="#AE020B" />}
            <Text className="text-[#AE020B] font-bold text-xs">{isDetecting ? 'Detecting exact GPS address...' : 'Use Current Location (Auto-fill fields)'}</Text>
          </Pressable>
          <View className="gap-4">
            {field('name', 'Address Label (e.g. Home, Work)', 'Home', { required: 'Label is required' })}
            {field('fullName', 'Full Name', 'Your full name', { required: 'Full name is required' })}
            {field('phone', 'Phone Number', '10-digit number', {
              required: 'Phone number is required',
              pattern: { value: /^[6-9]\d{9}$/, message: 'Enter a valid 10-digit phone number' },
            }, { keyboardType: 'phone-pad', maxLength: 10 })}
            {field('address', 'Street Address', 'Flat, House no., Area, Street', { required: 'Address is required' })}
            <View className="flex-row gap-3">
              {field('city', 'City', 'City', { required: 'City is required' }, { className: 'flex-1' })}
              {field('state', 'State', 'State', { required: 'State is required' }, { className: 'flex-1' })}
            </View>
            <View className="flex-row gap-3">
              {field('zipCode', 'Zip Code', 'Zip code', { required: 'Zip code is required' }, { className: 'flex-1', keyboardType: 'number-pad' })}
              {field('country', 'Country', 'Country', { required: 'Country is required' }, { className: 'flex-1' })}
            </View>
            <View className="flex-row gap-3 pt-4">
              <Pressable onPress={handleSubmit(onSubmit)} disabled={isLoading} className={`flex-1 rounded-xl overflow-hidden ${isLoading ? 'opacity-50' : ''}`}>
                <LinearGradient colors={['#AE020B', '#7B0A0A']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingVertical: 14, alignItems: 'center' }}>
                  <Text className="text-white font-extrabold">{isLoading ? 'Saving...' : editingAddress ? 'Update' : 'Save Address'}</Text>
                </LinearGradient>
              </Pressable>
              <Pressable onPress={resetForm} className="px-6 py-3.5 bg-gray-100 rounded-xl"><Text className="text-gray-700 font-semibold">Cancel</Text></Pressable>
            </View>
          </View>
        </View>
      ) : (
        <View>
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center gap-2 flex-1">
              <MapPin size={20} color="#AE020B" />
              <Text className="text-lg font-black text-gray-800 dark:text-gray-100">Select Delivery Location</Text>
            </View>
            <Pressable onPress={() => setIsFormOpen(true)} className="flex-row items-center gap-1">
              <Plus size={14} color="#AE020B" />
              <Text className="text-[#AE020B] font-extrabold text-sm">Add New</Text>
            </Pressable>
          </View>

          <Pressable onPress={handleUseCurrentLocation} className="mb-4 p-3.5 bg-rose-500/10 border border-rose-200 rounded-2xl flex-row items-center justify-between gap-3">
            <View className="flex-row items-center gap-3 flex-1">
              <View className="w-10 h-10 rounded-full bg-[#AE020B] items-center justify-center">
                {isDetecting ? <Spinner size={18} /> : <Navigation size={18} color="#FFFFFF" />}
              </View>
              <View className="flex-1">
                <Text className="font-extrabold text-sm text-gray-900 dark:text-gray-100">{isDetecting ? 'Detecting GPS Location...' : 'Use Current Location'}</Text>
                <Text numberOfLines={1} className="text-xs text-gray-500 mt-1">
                  {currentLocation?.fullAddress || currentLocation?.formattedAddress || 'Enable GPS for accurate delivery detection'}
                </Text>
              </View>
            </View>
            <ChevronRight size={16} color="#9CA3AF" />
          </Pressable>

          <View className="flex-row items-center mb-3">
            <View className="flex-1 h-px bg-gray-200" />
            <Text className="mx-3 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Or Saved Addresses</Text>
            <View className="flex-1 h-px bg-gray-200" />
          </View>

          {isLoading && addresses.length === 0 ? (
            <Text className="py-12 text-center text-gray-500">Loading addresses...</Text>
          ) : addresses.length === 0 ? (
            <View className="py-8 items-center">
              <MapPin size={44} color="#D1D5DB" />
              <Text className="text-sm font-semibold text-gray-600 mb-4 mt-2">No addresses saved yet.</Text>
              <Pressable onPress={() => setIsFormOpen(true)} className="px-6 py-2.5 bg-[#AE020B] rounded-xl">
                <Text className="text-white text-xs font-bold">Add Your First Address</Text>
              </Pressable>
            </View>
          ) : (
            <View className="gap-3 mt-2">
              {addresses.map((address, idx) => {
                const id = address.id || address._id;
                return (
                  <Pressable key={id || idx} onPress={() => selectAddress(id)}
                    className={`flex-row items-start gap-3 p-4 rounded-2xl border ${address.isDefault ? 'bg-rose-50/50 border-[#AE020B]/30' : 'bg-gray-50 border-gray-100 dark:bg-neutral-900 dark:border-neutral-800'}`}>
                    <View className="mt-1">
                      {address.isDefault ? (
                        <View className="w-5 h-5 rounded-full bg-[#AE020B] items-center justify-center"><Check size={11} color="#FFFFFF" /></View>
                      ) : <View className="w-5 h-5 rounded-full border-2 border-gray-300" />}
                    </View>
                    <View className="flex-1">
                      <View className="flex-row items-center gap-2 mb-1">
                        <Text className="font-extrabold text-sm text-gray-800 dark:text-gray-200 capitalize">{address.name}</Text>
                        {address.isDefault ? (
                          <View className="px-1.5 py-0.5 bg-rose-100 rounded"><Text className="text-[#AE020B] text-[10px] font-extrabold uppercase">Default</Text></View>
                        ) : null}
                      </View>
                      <Text numberOfLines={1} className="text-xs font-semibold text-gray-600">{address.fullName}</Text>
                      <Text numberOfLines={1} className="text-xs text-gray-500 mt-0.5">{address.address}, {address.city}</Text>
                      <Text className="text-[11px] text-gray-400 mt-1">{address.phone}</Text>
                    </View>
                    <View className="flex-row items-center gap-1.5 self-center">
                      <Pressable onPress={() => handleEdit(address)} className="p-2 bg-gray-100 rounded-lg" accessibilityLabel="Edit"><Edit size={12} color="#4B5563" /></Pressable>
                      <Pressable onPress={() => handleDelete(id)} className="p-2 bg-rose-50 rounded-lg" accessibilityLabel="Delete"><Trash2 size={12} color="#E11D48" /></Pressable>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      )}
    </BottomSheet>
  );
}

export default AddressBottomSheet;
