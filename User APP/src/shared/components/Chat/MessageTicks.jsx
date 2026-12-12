import { Check, CheckCheck } from 'lucide-react-native';

/**
 * Port of shared/components/Chat/MessageTicks.jsx: WhatsApp-style ticks for a
 * message YOU sent. sent = one grey tick, delivered = two grey, seen = two blue.
 */
export default function MessageTicks({ status, tone = 'onDark' }) {
  if (!status) return null;
  const idle = tone === 'onDark' ? 'rgba(255,255,255,0.6)' : '#9CA3AF';
  const seen = tone === 'onDark' ? '#7DD3FC' : '#0EA5E9';
  if (status === 'seen') return <CheckCheck size={14} color={seen} accessibilityLabel="Seen" />;
  if (status === 'delivered') return <CheckCheck size={14} color={idle} accessibilityLabel="Delivered" />;
  return <Check size={14} color={idle} accessibilityLabel="Sent" />;
}
