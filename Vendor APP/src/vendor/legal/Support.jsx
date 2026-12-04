import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import {
  ArrowLeft, HelpCircle, Phone, Mail, User, MessageCircle, Clock, MapPin, ChevronDown, Send,
  Package, IndianRupee, Layers, Shield, CheckCircle,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { TextField, Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

/** Port of Vendor/pages/Support (public seller helpdesk; text copied from the web page). */
const CONTACT_INFO = {
  name: "Mohmmad Jain kankudti",
  email: "peoplesleagueofelectronics@gmail.com",
  phone: "9513164326",
  address: "SHOP NO 25, R.S NO. 1045/3, Ujwal Nagar Main Road, 2nd Cross Left Side, Belagavi, Karnataka - 590010",
  hours: "Monday – Saturday: 9:00 AM – 7:00 PM IST",
};

const SELLER_FAQS = [
  {
    q: "How do I start selling on PLE as a new vendor?",
    a: "You can click on 'Register as Vendor', provide your business details, GSTIN, Bank details, and store name. Once our onboarding team reviews your documents, your account will be activated within 24–48 hours.",
  },
  {
    q: "When and how are vendor payouts and settlements processed?",
    a: "Payout settlements are automatically calculated following order delivery confirmation and return-window clearance. Payouts are transferred directly into your registered bank account via NEFT/RTGS.",
  },
  {
    q: "How do I upload and manage bulk product listings?",
    a: "Log in to your Vendor Dashboard, navigate to 'Products' > 'Bulk Upload' to download our Excel/CSV template, enter your SKU details and prices, and upload them for instant catalog processing.",
  },
  {
    q: "How do I respond to customer return requests?",
    a: "Return requests are visible in the 'Return Requests' tab in your vendor dashboard. You can inspect customer reasons, verify images, and approve replacement or refund processing.",
  },
  {
    q: "How do B2B Direct RFQs and Quotations work for sellers?",
    a: "Verified sellers receive custom B2B buyer inquiries in their 'B2B Enquiries' and 'Direct RFQs' panel, where you can prepare tailored bulk quotations with tiered volume discounts.",
  },
];

const SELLER_HELP_CHANNELS = [
  { icon: IndianRupee, title: 'Payouts & Settlements', desc: 'Bank account updates, payout cycle, commission inquiries' },
  { icon: Layers, title: 'Catalog & Product Listings', desc: 'Bulk uploads, category approval, image guidelines' },
  { icon: Package, title: 'Orders & Warehouse Pickup', desc: 'Courier dispatch, airway bills (AWB), pickup delays' },
  { icon: Shield, title: 'GST, Tax & Compliance', desc: 'TDS/TCS certificates, GST invoice corrections' },
];

const CATEGORIES = ['Payouts & Settlements', 'Catalog & Product Approvals', 'Onboarding & Document Verification', 'Order Dispatch & Pickup Issues', 'B2B Quotes & Sourcing', 'General Support'];

const EMPTY = { name: '', storeName: '', email: '', phone: '', category: 'Payouts & Settlements', message: '' };

function Field({ label, children }) {
  return (
    <View>
      <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">{label}</Text>
      {children}
    </View>
  );
}

export function VendorSupport() {
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.name || !form.email || !form.message) return toast.error('Please fill in all required fields.');
    setBusy(true);
    try {
      // Creates a real support ticket linked to the seller account.
      await api.post('/support/contact', { ...form, subject: form.category });
      setSubmitted(true);
      toast.success('Support ticket created. Our seller desk will reach out promptly!');
      setForm(EMPTY);
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || 'Could not send your message. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const whatsapp = `https://wa.me/91${CONTACT_INFO.phone}?text=${encodeURIComponent('Hello PLE Vendor Support, I need help with my seller account')}`;

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="flex-row items-center gap-2 px-3 h-14 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800">
        <Pressable onPress={() => navigate(-1)} hitSlop={10} className="p-2" accessibilityLabel="Back"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-[10px] font-bold text-[#AE020B] uppercase">Seller Hub</Text>
          <View className="flex-row items-center gap-1.5"><HelpCircle size={15} color="#AE020B" /><Text className="text-[15px] font-bold text-gray-900 dark:text-white">Vendor Support & Helpdesk</Text></View>
        </View>
        <Pressable onPress={() => navigate('/vendor/privacy-policy')} hitSlop={6}><Text className="text-xs font-semibold text-[#AE020B]">Privacy</Text></Pressable>
      </View>
      <ScrollView contentContainerClassName="p-4 gap-4 pb-10" keyboardShouldPersistTaps="handled">
        <View className="rounded-2xl p-5 bg-[#7B0A0A] gap-3">
          <Text className="text-[10px] font-bold text-red-200 uppercase">Dedicated Vendor Relationship Manager</Text>
          <View className="flex-row items-center gap-2"><User size={18} color="#FFFFFF" /><Text className="text-lg font-extrabold text-white">{CONTACT_INFO.name}</Text></View>
          <Text className="text-xs text-red-100">Head of Seller Support & Operations • Peoples League Of Electronics</Text>
          <View className="gap-2">
            <Pressable onPress={() => Linking.openURL(`tel:${CONTACT_INFO.phone}`)} className="h-11 rounded-xl bg-white flex-row items-center justify-center gap-2"><Phone size={16} color="#7B0A0A" /><Text className="font-bold text-[#7B0A0A]">Call: {CONTACT_INFO.phone}</Text></Pressable>
            <View className="flex-row gap-2">
              <Pressable onPress={() => Linking.openURL(`mailto:${CONTACT_INFO.email}`)} className="flex-1 h-11 rounded-xl bg-white/15 flex-row items-center justify-center gap-2"><Mail size={15} color="#FFFFFF" /><Text className="font-bold text-white text-xs">Email Seller Desk</Text></Pressable>
              <Pressable onPress={() => Linking.openURL(whatsapp)} className="flex-1 h-11 rounded-xl bg-green-600 flex-row items-center justify-center gap-2"><MessageCircle size={15} color="#FFFFFF" /><Text className="font-bold text-white text-xs">WhatsApp</Text></Pressable>
            </View>
          </View>
          <View className="gap-1.5">
            <View className="flex-row gap-2"><Mail size={13} color="#FECACA" /><Text className="text-xs text-red-100 flex-1">{CONTACT_INFO.email}</Text></View>
            <View className="flex-row gap-2"><Clock size={13} color="#FECACA" /><Text className="text-xs text-red-100 flex-1">{CONTACT_INFO.hours}</Text></View>
            <View className="flex-row gap-2"><MapPin size={13} color="#FECACA" /><Text className="text-xs text-red-100 flex-1">{CONTACT_INFO.address}</Text></View>
          </View>
        </View>

        <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Seller Assistance Channels</Text>
        <View className="flex-row flex-wrap justify-between gap-y-3">
          {SELLER_HELP_CHANNELS.map((ch) => (
            <View key={ch.title} style={{ width: '48.5%' }} className="bg-white dark:bg-zinc-900 rounded-xl p-3.5 border border-gray-200 dark:border-zinc-800 gap-2">
              <View className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/30 items-center justify-center"><ch.icon size={17} color="#AE020B" /></View>
              <Text className="text-[13px] font-bold text-gray-900 dark:text-white">{ch.title}</Text>
              <Text className="text-[11px] text-gray-500">{ch.desc}</Text>
            </View>
          ))}
        </View>

        <View className="bg-white dark:bg-zinc-900 rounded-xl p-4 border border-gray-200 dark:border-zinc-800 gap-3">
          <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Submit Seller Inquiry</Text>
          <Text className="text-xs text-gray-500">Need help with store onboarding, catalogue approval, or payout verification? Send our operations team a direct message.</Text>
          {submitted ? (
            <View className="items-center py-4 gap-2">
              <CheckCircle size={36} color="#16A34A" />
              <Text className="font-bold text-gray-900 dark:text-white">Inquiry Submitted!</Text>
              <Text className="text-xs text-gray-500 text-center">Our vendor relations team has received your ticket and will follow up via email or phone.</Text>
              <Pressable onPress={() => setSubmitted(false)} className="mt-2 px-4 py-2 rounded-lg border border-gray-300"><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Submit Another Inquiry</Text></Pressable>
            </View>
          ) : (
            <>
              <Field label="Contact Person Name *"><TextField value={form.name} onChangeText={set('name')} placeholder="Your full name" autoCapitalize="words" /></Field>
              <Field label="Store / Business Name"><TextField value={form.storeName} onChangeText={set('storeName')} placeholder="e.g. Acme Electronics" /></Field>
              <Field label="Registered Email *"><TextField value={form.email} onChangeText={set('email')} placeholder="vendor@company.com" keyboardType="email-address" autoCapitalize="none" /></Field>
              <Field label="Phone Number"><TextField value={form.phone} onChangeText={set('phone')} placeholder="10-digit number" keyboardType="phone-pad" /></Field>
              <Field label="Inquiry Category"><Select value={form.category} onChange={set('category')} options={CATEGORIES} title="Inquiry Category" /></Field>
              <Field label="Details & Message *"><TextField multiline value={form.message} onChangeText={set('message')} placeholder="Please provide full details (Order IDs, Product IDs, settlement references)..." /></Field>
              <Pressable onPress={submit} disabled={busy} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-50' : ''}`}>
                {busy ? <Spinner size={16} /> : <Send size={16} color="#FFFFFF" />}
                <Text className="text-white font-bold">{busy ? 'Sending...' : 'Send Inquiry'}</Text>
              </Pressable>
            </>
          )}
        </View>

        <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Seller FAQs</Text>
        {SELLER_FAQS.map((f, i) => (
          <Pressable key={f.q} onPress={() => setOpenFaq(openFaq === i ? null : i)} className="bg-white dark:bg-zinc-900 rounded-xl p-4 border border-gray-200 dark:border-zinc-800">
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 text-[13px] font-bold text-gray-900 dark:text-white">{f.q}</Text>
              <ChevronDown size={16} color="#6B7280" style={{ transform: [{ rotate: openFaq === i ? '180deg' : '0deg' }] }} />
            </View>
            {openFaq === i ? <Text className="text-xs text-gray-600 dark:text-gray-300 mt-2 leading-5">{f.a}</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </Screen>
  );
}

export default VendorSupport;
