import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, View } from 'react-native';
import {
  ArrowLeft, FileText, Shield, Users, Award, Briefcase, Truck, RefreshCw, CheckCircle, Sun, Moon, Info, CheckSquare,
} from 'lucide-react-native';
import { useNavigate, useParams, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { useThemeStore } from '../../shared/store/themeStore';
import { legalContent } from '../../modules/UserApp/data/legalContent';
import { hubPolicySlug, usePublishedPolicy } from './published';

const hub = require('./content/PoliciesHub.json');

const ICONS = {
  FiFileText: FileText, FiShield: Shield, FiUsers: Users, FiAward: Award, FiBriefcase: Briefcase,
  FiTruck: Truck, FiRefreshCw: RefreshCw, FiCheckCircle: CheckCircle, FiInfo: Info, FiCheckSquare: CheckSquare,
};

/**
 * Port of UserApp/pages/PortalPoliciesHub.jsx (/portal/policies/b2c|b2b):
 * every policy of the chosen portal, switched by the pill tabs, read before
 * agreeing on the portal selection screen.
 */
export function PortalPoliciesHub() {
  const navigate = useNavigate();
  const { portalType } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme, setTheme } = useThemeStore();
  const dark = theme === 'dark';
  const scrollRef = useRef(null);

  const currentPortal = (portalType || '').toLowerCase() === 'b2b' ? 'b2b' : 'b2c';
  const policiesList = currentPortal === 'b2b' ? hub.b2b : hub.b2c;
  const queryPolicy = searchParams.get('policy');
  const [selectedPolicyId, setSelectedPolicyId] = useState(queryPolicy || policiesList[0].id);

  useEffect(() => {
    if (queryPolicy && policiesList.some((p) => p.id === queryPolicy)) setSelectedPolicyId(queryPolicy);
    else setSelectedPolicyId(policiesList[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPortal, queryPolicy]);

  const select = (id) => {
    setSelectedPolicyId(id);
    setSearchParams({ policy: id });
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const { doc: publishedPolicy } = usePublishedPolicy(hubPolicySlug(currentPortal, selectedPolicyId));
  const data = useMemo(() => publishedPolicy || legalContent[selectedPolicyId] || hub.extra[selectedPolicyId] || {
    title: 'Policy Document', category: 'Legal', lastUpdated: 'June 2026', intro: 'Please refer to the official documentation on the PLE platform.', sections: [],
  }, [selectedPolicyId, publishedPolicy]);
  const meta = policiesList.find((p) => p.id === selectedPolicyId) || policiesList[0];
  const Icon = ICONS[meta.icon] || FileText;
  const sections = (Array.isArray(data.sections) ? data.sections.flat(Infinity) : []).filter((s) => s && typeof s === 'object');

  // The web's "Print Policy": the phone's share sheet (print, save or send).
  const share = () => {
    const body = sections.map((s) => `${s.heading || s.title}\n${(s.clauses || [s.content]).flat(Infinity).join('\n')}`).join('\n\n');
    Share.share({ title: data.title, message: `${data.title || meta.title}\n\n${data.intro || ''}\n\n${body}` }).catch(() => {});
  };

  return (
    <Screen className={dark ? 'bg-zinc-950' : 'bg-gray-50'}>
      <View className={`h-14 px-4 flex-row items-center justify-between border-b ${dark ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-gray-200'}`}>
        <View className="flex-row items-center gap-3 flex-1">
          <Pressable onPress={() => navigate(-1)} className={`p-2 rounded-xl border ${dark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'}`} accessibilityLabel="Back to Selection Portal">
            <ArrowLeft size={16} color={dark ? '#D4D4D8' : '#374151'} />
          </Pressable>
          <Text className={`text-sm font-black ${dark ? 'text-zinc-100' : 'text-gray-900'}`}>PLE <Text className="text-[#AE020B] font-black">Policies Hub</Text></Text>
        </View>
        <Pressable onPress={() => setTheme(dark ? 'light' : 'dark')} className={`p-2 rounded-xl border ${dark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'}`} accessibilityLabel="Toggle Theme">
          {dark ? <Sun size={16} color="#FACC15" /> : <Moon size={16} color="#374151" />}
        </Pressable>
      </View>

      <View className={`border-b ${dark ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-gray-200'}`}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
          {policiesList.map((p) => {
            const on = p.id === selectedPolicyId;
            const PIcon = ICONS[p.icon] || FileText;
            return (
              <Pressable key={p.id} onPress={() => select(p.id)}
                className={`flex-row items-center gap-1.5 px-3 py-1.5 rounded-full ${on ? 'bg-[#AE020B]' : dark ? 'bg-zinc-900 border border-zinc-800' : 'bg-gray-100 border border-gray-200'}`}>
                <PIcon size={12} color={on ? '#FFFFFF' : dark ? '#A1A1AA' : '#374151'} />
                <Text className={`text-xs font-bold ${on ? 'text-white' : dark ? 'text-zinc-400' : 'text-gray-700'}`}>{p.title}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View className={`rounded-3xl border p-6 gap-6 ${dark ? 'bg-zinc-900/70 border-zinc-800' : 'bg-white border-gray-200'}`}>
          <View className={`border-b pb-6 gap-4 ${dark ? 'border-zinc-800' : 'border-gray-200'}`}>
            <View className="flex-row items-start gap-3.5">
              <View className="w-12 h-12 rounded-2xl bg-[#AE020B]/10 items-center justify-center">
                <Icon size={24} color="#AE020B" />
              </View>
              <View className="flex-1">
                <View className="flex-row items-center gap-2 flex-wrap mb-1">
                  <View className={`px-2 py-0.5 rounded-full ${currentPortal === 'b2b' ? 'bg-amber-500/10' : 'bg-red-500/10'}`}>
                    <Text className={`text-[10px] font-extrabold uppercase tracking-wider ${currentPortal === 'b2b' ? 'text-amber-600' : 'text-red-600'}`}>{meta.badge || 'Official Policy'}</Text>
                  </View>
                  <Text className="text-[10px] font-semibold text-gray-400">Last Updated: {data.lastUpdated || 'June 2026'}</Text>
                </View>
                <Text className={`text-xl font-black ${dark ? 'text-zinc-50' : 'text-gray-900'}`}>{data.title || meta.title}</Text>
              </View>
            </View>
            <Pressable onPress={share} className={`self-start px-3 py-1.5 rounded-xl border ${dark ? 'border-zinc-700 bg-zinc-800' : 'border-gray-200 bg-gray-50'}`}>
              <Text className={`text-xs font-bold ${dark ? 'text-zinc-300' : 'text-gray-700'}`}>Print Policy</Text>
            </Pressable>
          </View>

          {data.intro ? (
            <View className={`p-4 rounded-2xl border ${dark ? 'bg-zinc-800/40 border-zinc-800' : 'bg-gray-50/70 border-gray-100'}`}>
              <Text className={`text-xs leading-relaxed font-medium ${dark ? 'text-zinc-300' : 'text-gray-700'}`}>{data.intro}</Text>
            </View>
          ) : null}

          <View className="gap-8 pt-2">
            {sections.length === 0 ? (
              <View className="items-center py-12">
                <FileText size={32} color="#9CA3AF" />
                <Text className="text-sm text-gray-400 mt-2 text-center">Detailed policy clauses are available upon verified registration.</Text>
              </View>
            ) : sections.map((section, sIdx) => {
              const heading = section.heading || section.title || `Section ${sIdx + 1}`;
              const raw = section.clauses || (section.content ? [section.content] : []);
              const clauses = Array.isArray(raw) ? raw.flat(Infinity) : [String(raw)];
              return (
                // eslint-disable-next-line react/no-array-index-key
                <View key={sIdx} className="gap-3">
                  <View className="flex-row items-center gap-2">
                    <View className="w-1.5 h-5 bg-[#AE020B] rounded-full" />
                    <Text className={`text-base font-bold flex-1 ${dark ? 'text-zinc-100' : 'text-gray-900'}`}>{heading}</Text>
                  </View>
                  <View className="gap-2.5 pl-3.5">
                    {clauses.map((clause, cIdx) => {
                      const isBullet = typeof clause === 'string' && (clause.startsWith('•') || clause.startsWith('-'));
                      return (
                        // eslint-disable-next-line react/no-array-index-key
                        <View key={cIdx} className={isBullet ? 'flex-row items-start gap-2' : ''}>
                          {isBullet ? <Text className="text-[#AE020B] font-black">•</Text> : null}
                          <Text selectable className={`text-xs leading-relaxed flex-1 ${dark ? 'text-zinc-300' : 'text-gray-600'}`}>
                            {isBullet ? clause.replace(/^[•-]\s*/, '') : clause}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </View>

          <View className={`border-t pt-6 mt-2 gap-4 ${dark ? 'border-zinc-800' : 'border-gray-200'}`}>
            <Text className="text-xs text-gray-400 font-medium">{data.footer || 'Peoples League Of Electronics Private Limited © 2026. All rights reserved.'}</Text>
            <Pressable onPress={() => navigate(-1)} className="flex-row items-center justify-center gap-2 px-5 py-2.5 bg-[#AE020B] rounded-xl">
              <CheckCircle size={14} color="#FFFFFF" />
              <Text className="text-white text-xs font-bold">Accept & Return to Portal</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

export default PortalPoliciesHub;
