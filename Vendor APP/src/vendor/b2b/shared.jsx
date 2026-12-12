import { View } from 'react-native';
import { Text } from '../../kit/Text';

/** Status and priority colours of the web's b2bEnquiryMockData, split into box and text classes. */
export const ENQUIRY_STATUS = {
  new: ['New', 'bg-blue-100', 'text-blue-700'],
  responded: ['Responded', 'bg-indigo-100', 'text-indigo-700'],
  quoted: ['Quoted', 'bg-amber-100', 'text-amber-700'],
  accepted: ['Accepted', 'bg-green-100', 'text-green-700'],
  rejected: ['Rejected', 'bg-red-100', 'text-red-700'],
  expired: ['Expired', 'bg-gray-100', 'text-gray-600'],
};
export const PRIORITY = {
  low: ['Low', 'bg-gray-100', 'text-gray-600'],
  medium: ['Medium', 'bg-blue-100', 'text-blue-700'],
  high: ['High', 'bg-orange-100', 'text-orange-700'],
  urgent: ['Urgent', 'bg-red-100', 'text-red-700'],
};

export function Tag({ map, value, label }) {
  const [text, box, color] = map[value] || [value, 'bg-gray-100', 'text-gray-600'];
  return <View className={`self-start px-2 py-0.5 rounded-full ${box}`}><Text className={`text-[10px] font-bold capitalize ${color}`}>{label || text}</Text></View>;
}

export const box = 'p-4 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5';
