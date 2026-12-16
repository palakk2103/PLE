import { Pressable, ScrollView, View } from 'react-native';
import { ArrowLeft, FileText, Shield, Users, Award, Briefcase } from 'lucide-react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { legalContent } from '../../modules/UserApp/data/legalContent';
import { usePublishedPolicy } from './published';

const ICONS = { terms: FileText, privacy: Shield, 'user-agreement': Users, trademark: Award, 'business-terms': Briefcase };

/** Port of UserApp/pages/LegalPage.jsx (/legal/:type): a legalContent document. */
const LEGAL_TYPES = ['terms', 'privacy', 'user-agreement', 'trademark', 'cookie', 'business-terms'];

export function LegalPage({ document: publishedDoc }) {
  const { type } = useParams();
  const navigate = useNavigate();
  const legalSlug = !publishedDoc && LEGAL_TYPES.includes(type) ? type : null;
  const published = usePublishedPolicy(legalSlug);
  if (published.loading) return <Screen className="bg-gray-50 dark:bg-zinc-950" />;
  const content = publishedDoc || published.doc || legalContent[type];

  if (!content) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center px-4">
          <Text className="text-2xl font-bold text-gray-800">Page Not Found</Text>
          <Text className="text-gray-500 mt-2 text-center">The requested legal document could not be found.</Text>
          <Pressable onPress={() => navigate('/home', { reset: true })} className="mt-6 px-4 py-2 bg-[#AE020B] rounded-xl">
            <Text className="text-white font-bold">Go Back Home</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  const Icon = ICONS[type] || FileText;
  return (
    <Screen className="bg-gray-50 dark:bg-zinc-950">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 }}>
        <View className="flex-row items-center gap-3 mb-6">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full bg-white border border-gray-200" accessibilityLabel="Go Back">
            <ArrowLeft size={20} color="#374151" />
          </Pressable>
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Icon size={18} color="#AE020B" />
              <Text className="text-xl font-extrabold text-gray-800 dark:text-zinc-100 flex-1">{content.title}</Text>
            </View>
            <Text className="text-xs text-gray-500 font-medium">Last updated: {content.lastUpdated}</Text>
          </View>
        </View>
        <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-6 gap-6">
          <Text className="text-sm text-gray-600 dark:text-zinc-400 leading-relaxed font-medium">{content.intro}</Text>
          <View className="border-t border-gray-100 dark:border-zinc-800 pt-6 gap-8">
            {content.sections.map((section, idx) => (
              // eslint-disable-next-line react/no-array-index-key
              <View key={idx} className="gap-3">
                <Text className="text-base font-bold text-gray-900 dark:text-zinc-100">{section.heading}</Text>
                <View className="gap-2">
                  {section.clauses.map((clause, cIdx) => (clause.startsWith('•') ? (
                    // eslint-disable-next-line react/no-array-index-key
                    <View key={cIdx} className="flex-row items-start gap-2 pl-4">
                      <Text className="text-[#AE020B]">•</Text>
                      <Text selectable className="flex-1 text-sm text-gray-600 dark:text-zinc-400 leading-relaxed">{clause.replace('•', '').trim()}</Text>
                    </View>
                  ) : (
                    // eslint-disable-next-line react/no-array-index-key
                    <Text key={cIdx} selectable className="text-sm text-gray-600 dark:text-zinc-400 leading-relaxed pl-2">{clause}</Text>
                  )))}
                </View>
              </View>
            ))}
          </View>
          {content.footer ? (
            <View className="border-t border-gray-100 dark:border-zinc-800 pt-6 items-center">
              <Text className="text-xs text-gray-500 text-center">{content.footer}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

export default LegalPage;
