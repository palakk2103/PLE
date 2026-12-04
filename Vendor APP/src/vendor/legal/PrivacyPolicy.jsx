import { Pressable, ScrollView, View } from 'react-native';
import { ArrowLeft, Shield, Download, Mail, Phone } from 'lucide-react-native';
import { Linking } from 'react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { shareTextFile } from '../../services/files';

/** Port of Vendor/pages/PrivacyPolicy (text copied from the web page). "Download" shares the text file. */
const CONTACT_DETAILS = {
  name: "Mohmmad Jain kankudti",
  email: "peoplesleagueofelectronics@gmail.com",
  phone: "9513164326",
  company: "Peoples League Of Electronics Private Limited (PLE)",
  address: "SHOP NO 25, R.S NO. 1045/3, Ujwal Nagar Main Road, 2nd Cross Left Side, Belagavi, Karnataka - 590010",
};

const SECTIONS = [
  {
    title: "1. Introduction & Scope",
    content: `Welcome to the Vendor & Seller Privacy Policy of Peoples League Of Electronics Private Limited ("PLE", "Company", "we", "us", or "our"). This Privacy Policy applies to all registered sellers, merchants, distributors, manufacturers, service partners, and authorized business representatives interacting with the PLE Vendor Portal, Vendor APIs, and Marketplace platforms.

As a registered Vendor or applicant, you entrust us with business details, tax identifiers, banking information, catalog data, and operational records. We take the privacy and confidentiality of your commercial and personal data with utmost priority.`
  },
  {
    title: "2. Information We Collect from Vendors",
    content: `To onboard, verify, and support your merchant account on PLE, we collect and process the following information:

A. Business & Identity Information
• Business / Legal Entity Name, Trade Name, and Company Registration details
• Authorized Representative's Name, Designation, and Contact Information
• GSTIN (GST Number) and PAN (Permanent Account Number)
• Address Proof (Registered Business Office & Dispatch / Pickup Warehouses)
• Government-issued ID proof of the primary business account holder

B. Banking & Financial Details
• Bank Account Number, Account Holder Name, and IFSC Code
• Cancelled Cheque / Bank verification documents for payout settlements
• Ledger transactions, settlement statements, platform commission deductions, and Tax Deducted/Collected at Source (TDS/TCS) records

C. Catalog, Inventory & Operational Data
• Product listings, SKU identifiers, descriptions, pricing, warranty terms, and stock levels
• Order dispatch, fulfillment records, shipping tracking numbers, and delivery confirmations
• Customer return and replacement inspections
• Chat conversations and support escalations conducted via the Vendor Portal`
  },
  {
    title: "3. How We Use Vendor Information",
    content: `We process merchant information for lawful business operations, including:
• Verifying seller eligibility, compliance with Indian e-commerce statutory requirements, and GST/PAN validation
• Facilitating marketplace product listings, catalog indexing, and customer order assignments
• Processing payouts, automated payment gateway settlements, and issuing tax invoices/credit notes
• Managing reverse logistics, returns verification, and customer dispute resolution
• Detecting, preventing, and mitigating fraudulent transactions, duplicate listings, or unauthorized brand representation
• Complying with mandatory tax reporting (GST, Income Tax TDS/TCS) and regulatory notices under applicable Indian laws`
  },
  {
    title: "4. Payouts, Financial Data & Third-Party Sharing",
    content: `We do not sell, rent, or trade vendor data to any third party for marketing purposes.
Data is strictly shared on a need-to-know basis with:
• Banking & Payment Gateway Partners: For processing automated settlements and refunds.
• Logistics & Courier Partners: For scheduling warehouse pickups and customer doorstep deliveries.
• Regulatory & Tax Authorities: As required by the GST Council, Central Board of Direct Taxes, or statutory law enforcement agencies under applicable legal warrants.
• Technical Service Providers: Cloud infrastructure providers hosting encrypted databases and audit logs under strict non-disclosure agreements.`
  },
  {
    title: "5. Data Security & Storage",
    content: `All vendor credentials, API tokens, and banking records are secured using enterprise-grade encryption (TLS/HTTPS in transit and AES-256 at rest). Multi-factor authentication (2FA) and role-based access control (RBAC) are enforced across the vendor backend. Sellers are responsible for keeping their vendor passwords and OTPs confidential.`
  },
  {
    title: "6. Vendor Rights & Account Termination",
    content: `Vendors have the right to review, update, or correct their store information, bank details, and contact points via the Vendor Profile Settings. 
Vendors may request termination or permanent deletion of their vendor profile via the Vendor Settings page or by contacting our Grievance Officer, subject to settlement of all outstanding customer orders, pending return windows, and statutory tax audit retention requirements.`
  },
  {
    title: "7. Grievance Officer & Contact Information",
    content: `For any privacy inquiries, data requests, or seller compliance questions, please contact our designated Grievance Officer:

Name: Mohmmad Jain kankudti
Designation: Grievance Officer & Vendor Operations Head
Company: Peoples League Of Electronics Private Limited
Email: peoplesleagueofelectronics@gmail.com
Phone / Mobile: 9513164326
Postal Address:
SHOP NO 25, R.S NO. 1045/3, Ujwal Nagar Main Road, 2ND CROSS, LEFT SIDE, Belagavi, Karnataka - 590010, India.`
  }
];

export function VendorPrivacyPolicy() {
  const navigate = useNavigate();
  const download = () => {
    const title = 'Vendor & Seller Privacy Policy - Peoples League Of Electronics Private Limited';
    const body = SECTIONS.map((s) => `${s.title}\n${s.content}`).join('\n\n');
    const text = `${title}\nLast updated: July 2026\n\n${body}`;
    shareTextFile(text, 'PLE_Vendor_Privacy_Policy.txt', 'text/plain').catch(() => {});
  };
  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="flex-row items-center gap-2 px-3 h-14 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800">
        <Pressable onPress={() => navigate(-1)} hitSlop={10} className="p-2" accessibilityLabel="Back"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-[10px] font-bold text-[#AE020B] uppercase">Vendor Portal</Text>
          <View className="flex-row items-center gap-1.5"><Shield size={15} color="#AE020B" /><Text className="text-[15px] font-bold text-gray-900 dark:text-white">Vendor Privacy Policy</Text></View>
        </View>
        <Pressable onPress={download} className="flex-row items-center gap-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-zinc-700">
          <Download size={14} color="#374151" /><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Download</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerClassName="p-4 gap-4 pb-10">
        <View className="rounded-2xl p-5 bg-[#7B0A0A]">
          <Text className="text-[10px] font-bold text-red-200 uppercase mb-2">Seller Protection & Compliance</Text>
          <Text className="text-xl font-extrabold text-white mb-2">Merchant Data Protection & Privacy</Text>
          <Text className="text-xs text-red-100 leading-5">This policy outlines our commitments regarding how merchant credentials, financial transactions, product catalogs, and payout records are handled with confidentiality and data protection standards.</Text>
          <Text className="text-[11px] text-red-200 mt-3">Last Updated: July 2026 • Applicability: All PLE Registered Sellers & Suppliers</Text>
        </View>
        {SECTIONS.map((s) => (
          <View key={s.title} className="bg-white dark:bg-zinc-900 rounded-xl p-4 border border-gray-200 dark:border-zinc-800">
            <Text className="text-[15px] font-bold text-gray-900 dark:text-white mb-2">{s.title}</Text>
            <Text className="text-[13px] text-gray-700 dark:text-gray-300 leading-[21px]">{s.content}</Text>
          </View>
        ))}
        <View className="bg-white dark:bg-zinc-900 rounded-xl p-4 border border-gray-200 dark:border-zinc-800 gap-2">
          <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Contact</Text>
          <Text className="text-xs text-gray-600 dark:text-gray-300">{CONTACT_DETAILS.company}</Text>
          <Pressable onPress={() => Linking.openURL(`mailto:${CONTACT_DETAILS.email}`)} className="flex-row items-center gap-2"><Mail size={14} color="#AE020B" /><Text className="text-xs font-semibold text-[#AE020B]">{CONTACT_DETAILS.email}</Text></Pressable>
          <Pressable onPress={() => Linking.openURL(`tel:${CONTACT_DETAILS.phone}`)} className="flex-row items-center gap-2"><Phone size={14} color="#AE020B" /><Text className="text-xs font-semibold text-[#AE020B]">{CONTACT_DETAILS.phone}</Text></Pressable>
          <Text className="text-xs text-gray-500">{CONTACT_DETAILS.address}</Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

export default VendorPrivacyPolicy;
