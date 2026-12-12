import { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { useForm, Controller } from 'react-hook-form';
import { launchImageLibrary } from 'react-native-image-picker';
import { HelpCircle, Upload, ArrowLeft } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { FormInput, Select } from '../../kit/form';
import { useSupportStore } from '../../shared/store/supportStore';

const CATEGORIES = ['Order Issue', 'Payment Issue', 'Refund Issue', 'Return Issue', 'Delivery Issue', 'Account Issue', 'Technical Issue', 'Other'];
const PRIORITIES = [
  { value: 'low', label: 'Low - General Question' },
  { value: 'medium', label: 'Medium - Needs Attention' },
  { value: 'high', label: 'High - Urgent Issue' },
];
const Label = ({ children }) => <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">{children}</Text>;

/** Port of UserApp/pages/HelpSupport.jsx: raise a support ticket (screenshot sent as a data URL, as on the web). */
export function HelpSupport() {
  const navigate = useNavigate();
  const createTicket = useSupportStore((s) => s.createTicket);
  const [preview, setPreview] = useState(null);
  const { control, handleSubmit, reset, setValue, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { subject: '', category: 'Order Issue', description: '', priority: 'medium', screenshot: '' },
  });

  const pickScreenshot = async () => {
    const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, includeBase64: true, quality: 0.7, maxWidth: 1600, maxHeight: 1600 });
    const a = res?.assets?.[0];
    if (res?.didCancel || !a?.base64) return;
    if ((a.fileSize || 0) > 2 * 1024 * 1024) { toast.error('Image size should be less than 2MB'); return; }
    const url = `data:${a.type || 'image/jpeg'};base64,${a.base64}`;
    setPreview(url);
    setValue('screenshot', url);
  };

  const onSubmit = async (data) => {
    try {
      const result = await createTicket({ subject: data.subject, category: data.category, description: data.description, priority: data.priority, screenshot: data.screenshot || null });
      if (result) {
        toast.success('Support ticket created successfully!');
        reset(); setPreview(null);
        navigate('/support-tickets');
      }
    } catch { toast.error('Failed to create ticket. Please try again.'); }
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <View className="flex-row items-center gap-3 mb-6">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <HelpCircle size={22} color="#7B0A0A" />
          <Text className="text-2xl font-bold text-gray-800 dark:text-white">Help & Support</Text>
        </View>
        <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-5 gap-5">
          <Text className="text-gray-600 dark:text-zinc-400">Have an issue with an order, payment, refund, or need technical help? Create a support ticket below, and our support team will assist you immediately.</Text>
          <FormInput control={control} name="subject" label="Subject *" rules={{ required: 'Subject is required' }} error={errors.subject} placeholder="Summarize your issue..." editable={!isSubmitting} />
          <View>
            <Label>Issue Category *</Label>
            <Controller control={control} name="category" render={({ field }) => <Select value={field.value} onChange={field.onChange} options={CATEGORIES} title="Issue Category" disabled={isSubmitting} />} />
          </View>
          <View>
            <Label>Urgency *</Label>
            <Controller control={control} name="priority" render={({ field }) => <Select value={field.value} onChange={field.onChange} options={PRIORITIES} title="Urgency" disabled={isSubmitting} />} />
          </View>
          <FormInput control={control} name="description" label="Description *" rules={{ required: 'Description cannot be empty' }} error={errors.description} multiline numberOfLines={5}
            placeholder="Provide all relevant details (order numbers, dates, error details) to help us resolve this quickly..." editable={!isSubmitting} />
          <View>
            <Label>Screenshot / Attachment (Optional)</Label>
            <View className="flex-row items-center gap-4">
              <Pressable onPress={pickScreenshot} disabled={isSubmitting} className="flex-row items-center gap-2 px-4 py-2 bg-gray-100 rounded-xl border border-gray-200">
                <Upload size={15} color="#374151" /><Text className="text-gray-700 font-semibold text-sm">Upload Image</Text>
              </Pressable>
              {preview ? (
                <View className="w-16 h-16 border border-gray-200 rounded-lg overflow-hidden bg-gray-50">
                  <Image source={{ uri: preview }} style={{ width: '100%', height: '100%' }} />
                  <Pressable onPress={() => { setPreview(null); setValue('screenshot', ''); }} className="absolute top-0 right-0 bg-red-500 rounded-bl px-1"><Text className="text-white text-xs font-bold">✕</Text></Pressable>
                </View>
              ) : null}
            </View>
          </View>
          <View className="flex-row gap-3 pt-3">
            <Pressable onPress={() => navigate('/support-tickets')} className="flex-1 bg-gray-100 py-3 rounded-xl items-center"><Text className="text-gray-700 font-bold">View My Tickets</Text></Pressable>
            <Pressable onPress={handleSubmit(onSubmit)} disabled={isSubmitting} className={`flex-1 bg-[#7B0A0A] py-3 rounded-xl items-center ${isSubmitting ? 'opacity-50' : ''}`}><Text className="text-white font-bold">{isSubmitting ? 'Submitting...' : 'Submit Ticket'}</Text></Pressable>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

export default HelpSupport;
