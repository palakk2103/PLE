import { View } from 'react-native';
import { Shield, User, Truck, Users } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { raisedByLine, participantsLine } from '../utils/rfqConversation';

/**
 * Who raised an RFQ, which vendor/shop it is for, and who is in its conversation.
 * Native port of frontend/src/shared/components/rfq/RfqRoutingBanner.jsx.
 */
export default function RfqRoutingBanner({ rfq, className = '' }) {
  const c = rfq?.conversation;
  if (!c) return null;
  const bySuperAdmin = c.raisedBySuperAdmin;
  const forLabel = c.mode === 'brokered' ? 'Vendors invited by the Super Admin' : `${c.targetName}${c.mode === 'ple' ? ' (PLE shop)' : ' (Vendor)'}`;

  return (
    <View className={`rounded-2xl border p-3 gap-1.5 ${bySuperAdmin ? 'bg-indigo-50 border-indigo-200' : 'bg-slate-50 border-slate-200'} ${className}`}>
      <View className="flex-row flex-wrap items-center gap-1.5">
        {bySuperAdmin ? <Shield size={13} color="#4F46E5" /> : <User size={13} color="#6B7280" />}
        <Text className="text-xs font-semibold text-gray-600">Raised by:</Text>
        <Text className={`text-xs font-bold ${bySuperAdmin ? 'text-indigo-700' : 'text-gray-900'}`}>{raisedByLine(rfq) || '—'}</Text>
        {bySuperAdmin ? <View className="px-1.5 py-0.5 rounded bg-indigo-600"><Text className="text-[9px] font-black uppercase text-white">From Super Admin</Text></View> : null}
      </View>
      <View className="flex-row flex-wrap items-center gap-1.5">
        <Truck size={13} color="#6B7280" />
        <Text className="text-xs font-semibold text-gray-600">{c.mode === 'brokered' ? 'Sourcing:' : 'For:'}</Text>
        <Text className="text-xs font-bold text-gray-900">{forLabel}</Text>
        <Text className="text-xs font-semibold text-gray-600">· Buyer:</Text>
        <Text className="text-xs font-bold text-gray-900">{rfq.companyName}</Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-1.5">
        <Users size={12} color="#9CA3AF" />
        <Text className="text-[11px] text-gray-500">Conversation: </Text>
        <Text className="text-[11px] font-semibold text-gray-700 flex-shrink">{participantsLine(rfq)}</Text>
      </View>
    </View>
  );
}
