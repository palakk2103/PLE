import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { HelpCircle, Phone, Mail, User, MessageCircle, ArrowLeft, Clock, MapPin, ChevronDown, Send, Package, CreditCard, RefreshCw, Shield, CheckCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { TextField } from '../../kit/form';
import api from '../../shared/utils/api';

const CONTACT_INFO = {
  name: 'Mohmmad Jain kankudti',
  email: 'peoplesleagueofelectronics@gmail.com',
  phone: '9513164326',
  address: 'SHOP NO 25, R.S NO. 1045/3, Ujwal Nagar Main Road, 2nd Cross Left Side, Belagavi, Karnataka - 590010',
  hours: 'Monday – Saturday: 9:00 AM – 7:00 PM IST',
};
const FAQ_ITEMS = [
  { q: 'How can I track my order status?', a: "You can track your order at any time by navigating to 'My Orders' in your account profile, or by using the 'Track Order' option with your order ID." },
  { q: 'What is the return and replacement policy?', a: "Products eligible for return or replacement can be requested within 7 days of delivery through the 'My Returns' section in your account. Items must be in original condition with intact packaging." },
  { q: 'How do I place a bulk B2B procurement order?', a: 'Businesses can register as a B2B buyer on our platform to get GST invoices, bulk volume discounts, and custom Request for Quotations (RFQ).' },
  { q: 'What payment methods are supported?', a: 'We support all major payment methods including UPI (Google Pay, PhonePe, Paytm), Credit/Debit Cards, Net Banking, and Business Wallet balances.' },
  { q: 'How do I claim warranty for electronic products?', a: 'All items sold on PLE come with standard manufacturer warranty or PLE certified warranty. You can initiate a warranty claim from your order detail page or contact our support team.' },
];
const QUICK_TOPICS = [
  { icon: Package, title: 'Orders & Shipping', desc: 'Tracking, delays, delivery updates' },
  { icon: RefreshCw, title: 'Returns & Refunds', desc: 'Return requests, replacement status' },
  { icon: CreditCard, title: 'Payments & Invoices', desc: 'GST invoices, payment issues, wallet' },
  { icon: Shield, title: 'Warranty & Repairs', desc: 'Brand warranty, repairs, service centers' },
];
const LEGAL_LINKS = [['/privacy-policy', 'Privacy Policy'], ['/terms-and-conditions', 'Terms & Conditions'], ['/return-policy', 'Return Policy'], ['/warranty-policy', 'Warranty Policy']];
const EMPTY = { name: '', email: '', phone: '', subject: '', message: '' };
const Label = ({ children }) => <Text className="text-xs font-bold text-gray-700 dark:text-zinc-300 mb-1">{children}</Text>;

/** Port of UserApp/pages/Support.jsx (the public contact page; works signed in or as a visitor). */
export function Support() {
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const set = (k) => (v) => setForm((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    if (!form.name || !form.email || !form.message) { toast.error('Please fill in all required fields.'); return; }
    setSubmitting(true);
    try {
      await api.post('/support/contact', form);
      setSubmitted(true);
      toast.success('Your message has been received. Our support team will contact you shortly!');
      setForm(EMPTY);
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || 'Could not send your message. Please try again.');
    } finally { setSubmitting(false); }
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 56, gap: 24 }}>
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full bg-white border border-gray-200"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <View className="flex-row items-center gap-2"><HelpCircle size={20} color="#7B0A0A" /><Text className="text-xl font-extrabold text-gray-800 dark:text-white">Help & Support</Text></View>
            <Text className="text-xs text-gray-500 font-medium">We&apos;re here to help you with any questions or issues</Text>
          </View>
        </View>

        <LinearGradient colors={['#7B0A0A', '#910C0C', '#550505']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 24, overflow: 'hidden' }}>
          <View className="absolute -right-10 -bottom-10 w-48 h-48 bg-white/5 rounded-full" />
          <View className="gap-6">
            <View>
              <View className="self-start px-3 py-1 bg-white/15 rounded-full mb-3"><Text className="text-white text-xs font-semibold uppercase tracking-wider">Direct Support Representative</Text></View>
              <View className="flex-row items-center gap-2"><User size={22} color="rgba(255,255,255,0.8)" /><Text className="text-2xl font-extrabold text-white flex-1">{CONTACT_INFO.name}</Text></View>
              <Text className="text-sm text-red-100 mt-1">Customer & Grievance Support Head • Peoples League Of Electronics</Text>
            </View>
            <View className="gap-3 pt-2">
              <Pressable onPress={() => Linking.openURL(`tel:${CONTACT_INFO.phone}`)} className="flex-row items-center justify-center gap-2.5 px-4 py-3 bg-white rounded-2xl">
                <Phone size={16} color="#7B0A0A" /><Text className="text-[#7B0A0A] font-bold text-sm">Call: {CONTACT_INFO.phone}</Text>
              </Pressable>
              <Pressable onPress={() => Linking.openURL(`mailto:${CONTACT_INFO.email}`)} className="flex-row items-center justify-center gap-2.5 px-4 py-3 bg-white/15 rounded-2xl border border-white/20">
                <Mail size={16} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Email Us</Text>
              </Pressable>
              <Pressable onPress={() => Linking.openURL(`https://wa.me/91${CONTACT_INFO.phone}?text=Hello%20PLE%20Support,%20I%20need%20help%20with%20`)} className="flex-row items-center justify-center gap-2.5 px-4 py-3 bg-emerald-500 rounded-2xl">
                <MessageCircle size={16} color="#FFFFFF" /><Text className="text-white font-bold text-sm">WhatsApp Chat</Text>
              </Pressable>
            </View>
            <View className="border-t border-white/15 pt-4 gap-3">
              <View className="flex-row items-center gap-2"><Mail size={14} color="rgba(255,255,255,0.7)" /><Text className="text-xs text-red-100 flex-1" numberOfLines={1}>{CONTACT_INFO.email}</Text></View>
              <View className="flex-row items-center gap-2"><Clock size={14} color="rgba(255,255,255,0.7)" /><Text className="text-xs text-red-100 flex-1">{CONTACT_INFO.hours}</Text></View>
              <View className="flex-row items-start gap-2"><MapPin size={14} color="rgba(255,255,255,0.7)" /><Text className="text-xs text-red-100 flex-1">{CONTACT_INFO.address}</Text></View>
            </View>
          </View>
        </LinearGradient>

        <View>
          <Text className="text-base font-bold text-gray-800 dark:text-white mb-3 px-1">Quick Help Topics</Text>
          <View className="flex-row flex-wrap gap-3">
            {QUICK_TOPICS.map(({ icon: Icon, title, desc }) => (
              <View key={title} style={{ width: '48%' }} className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800">
                <View className="w-10 h-10 rounded-xl bg-red-50 items-center justify-center mb-3"><Icon size={18} color="#7B0A0A" /></View>
                <Text className="font-bold text-gray-800 dark:text-white text-sm">{title}</Text>
                <Text className="text-xs text-gray-500 mt-0.5">{desc}</Text>
              </View>
            ))}
          </View>
        </View>

        <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-6">
          <Text className="text-lg font-bold text-gray-800 dark:text-white mb-1">Send Us a Message</Text>
          <Text className="text-xs text-gray-500 mb-5">Have a specific question or complaint? Fill out the form below and we will respond via email or phone.</Text>
          {submitted ? (
            <View className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 items-center gap-3">
              <CheckCircle size={30} color="#059669" />
              <Text className="font-bold text-emerald-900 text-base">Message Sent Successfully!</Text>
              <Text className="text-xs text-emerald-700 text-center">Thank you for reaching out. A representative from our team will review your query and contact you within 24 hours.</Text>
              <Pressable onPress={() => setSubmitted(false)} className="px-4 py-2 bg-emerald-600 rounded-xl"><Text className="text-white text-xs font-bold">Send Another Message</Text></Pressable>
            </View>
          ) : (
            <View className="gap-4">
              <View><Label>Your Full Name *</Label><TextField value={form.name} onChangeText={set('name')} placeholder="e.g. John Doe" autoComplete="name" /></View>
              <View><Label>Email Address *</Label><TextField value={form.email} onChangeText={set('email')} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" /></View>
              <View><Label>Phone Number (Optional)</Label><TextField value={form.phone} onChangeText={set('phone')} placeholder="10-digit number" keyboardType="phone-pad" /></View>
              <View><Label>Subject / Order ID</Label><TextField value={form.subject} onChangeText={set('subject')} placeholder="e.g. Order #12345 inquiry" /></View>
              <View><Label>Your Message / Query *</Label><TextField value={form.message} onChangeText={set('message')} multiline numberOfLines={4} placeholder="Describe your issue or question in detail..." /></View>
              <Pressable onPress={submit} disabled={submitting} className={`py-3 bg-[#7B0A0A] rounded-xl flex-row items-center justify-center gap-2 ${submitting ? 'opacity-50' : ''}`}>
                <Send size={16} color="#FFFFFF" /><Text className="text-white font-bold text-sm">{submitting ? 'Sending...' : 'Submit Inquiry'}</Text>
              </Pressable>
            </View>
          )}
        </View>

        <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-6">
          <Text className="text-lg font-bold text-gray-800 dark:text-white mb-1">Frequently Asked Questions</Text>
          <Text className="text-xs text-gray-500 mb-4">Quick answers to common queries</Text>
          <View className="gap-2">
            {FAQ_ITEMS.map((item, i) => {
              const open = openFaq === i;
              return (
                <View key={i} className="border border-gray-100 rounded-xl overflow-hidden">
                  <Pressable onPress={() => setOpenFaq(open ? null : i)} className="px-4 py-3 flex-row items-center justify-between gap-2">
                    <Text className="font-bold text-xs text-gray-800 dark:text-white flex-1">{item.q}</Text>
                    <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><ChevronDown size={16} color={open ? '#7B0A0A' : '#9CA3AF'} /></View>
                  </Pressable>
                  {open ? <View className="px-4 pb-3 pt-1 border-t border-gray-100 bg-gray-50/40"><Text className="text-xs text-gray-600 leading-relaxed">{item.a}</Text></View> : null}
                </View>
              );
            })}
          </View>
        </View>

        <View className="bg-red-50/50 border border-red-100 rounded-2xl p-5 gap-2">
          <Text className="font-bold text-[#7B0A0A] text-sm">Helpful Legal Links</Text>
          <View className="flex-row flex-wrap gap-2 pt-1">
            {LEGAL_LINKS.map(([to, label]) => (
              <Pressable key={to} onPress={() => navigate(to)} className="px-2.5 py-1 bg-white border border-red-200 rounded-lg"><Text className="text-xs text-[#7B0A0A] font-semibold">{label}</Text></Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

export default Support;
