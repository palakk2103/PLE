import { Linking, Pressable, ScrollView, Share, View } from 'react-native';
import { ArrowLeft, Download, FileText } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2bStore } from '../../shared/store/b2bStore';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';

/**
 * One policy page, laid out like the web's (back arrow, icon + title, "last
 * updated" line, a white card with the intro, numbered sections whose text
 * keeps its line breaks, and a contact footer). The texts themselves are
 * extracted word for word from the web pages (scripts/extract-legal.js).
 *
 * The web's Download (a .txt file) becomes the phone's share sheet with the
 * same text, so it can be saved to Files, mailed or printed.
 */
export function useIsB2BUser() {
  const { isBusiness } = useBusinessBuyer();
  const user = useAuthStore((s) => s.user);
  const b2bUserRole = useB2bStore((s) => s.userRole);
  return Boolean(isBusiness || user?.role === 'b2bAdmin' || user?.role === 'b2bEmployee' || user?.isEmployee || b2bUserRole === 'business_buyer');
}

export function LegalDoc({
  icon: Icon = FileText, title, subtitle, intro, introBold = false, sections = [], footer, sectionIcon = false,
  download, downloadLabel = 'Download', shareTitle,
}) {
  const navigate = useNavigate();

  const onDownload = () => {
    const body = sections.map((s) => `${s.title}\n${s.content}`).join('\n\n');
    Share.share({ title: shareTitle || title, message: `${shareTitle || title}\n${subtitle || ''}\n\n${body}` }).catch(() => {});
  };

  return (
    <Screen className="bg-gray-50 dark:bg-zinc-950">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 }}>
        <View className="flex-row items-center justify-between gap-3 mb-6">
          <View className="flex-row items-center gap-3 flex-1">
            <Pressable
              onPress={() => navigate(-1)}
              accessibilityLabel="Go Back"
              className="p-2 rounded-full bg-white border border-gray-200"
            >
              <ArrowLeft size={20} color="#374151" />
            </Pressable>
            <View className="flex-1">
              <View className="flex-row items-center gap-2">
                <Icon size={18} color="#7B0A0A" />
                <Text className="text-xl font-extrabold text-gray-800 dark:text-zinc-100 flex-1">{title}</Text>
              </View>
              {subtitle ? <Text className="text-xs text-gray-500 font-medium">{subtitle}</Text> : null}
            </View>
          </View>
          {download ? (
            <Pressable onPress={onDownload} className="flex-row items-center gap-1.5 px-3.5 py-2 bg-primary-600 rounded-xl">
              <Download size={13} color="#FFFFFF" />
              <Text className="text-white text-xs font-bold">{downloadLabel}</Text>
            </Pressable>
          ) : null}
        </View>

        <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-6 gap-6">
          {intro ? (
            <Text className={`text-sm text-gray-600 dark:text-zinc-400 leading-relaxed ${introBold ? 'font-semibold' : ''}`}>{intro}</Text>
          ) : null}
          <View className="border-t border-gray-100 dark:border-zinc-800 pt-6 gap-6">
            {sections.map((section, idx) => (
              // eslint-disable-next-line react/no-array-index-key
              <View key={idx} className="gap-2">
                <View className="flex-row items-start gap-2">
                  {sectionIcon ? <FileText size={13} color="#7B0A0A" style={{ marginTop: 3 }} /> : null}
                  <Text className="text-base font-bold text-gray-800 dark:text-zinc-100 flex-1">{section.title}</Text>
                </View>
                <Text selectable className="text-sm text-gray-600 dark:text-zinc-400 leading-relaxed">{section.content}</Text>
              </View>
            ))}
          </View>
          {footer ? <View className="border-t border-gray-100 dark:border-zinc-800 pt-6 items-center gap-1">{footer}</View> : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

/** A footer line with tappable mail/phone links, as on the web. */
export function FooterNote({ children }) {
  return <Text className="text-xs text-gray-500 text-center">{children}</Text>;
}

export function MailLink({ to }) {
  return <Text onPress={() => Linking.openURL(`mailto:${to}`).catch(() => {})} className="text-[#7B0A0A] font-bold underline text-xs">{to}</Text>;
}

export function TelLink({ to }) {
  return <Text onPress={() => Linking.openURL(`tel:${to}`).catch(() => {})} className="text-[#7B0A0A] font-bold text-xs">{to}</Text>;
}

export default LegalDoc;
