import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { ArrowLeft } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import { useNavigate } from '../../router';
import { Screen } from '../../kit/web';
import { cn } from '../../utils/cn';

/**
 * The auth pages' shell (web: AuthSplitLayout below `lg` + the white card):
 * a grey page with one rounded card, scrolling clear of the keyboard, and the
 * card's top-left back arrow.
 */
export function AuthLayout({ children, back = true, onBack, cardClassName }) {
  const navigate = useNavigate();
  const { colorScheme } = useColorScheme();
  return (
    <Screen className="bg-gray-50 dark:bg-zinc-950">
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 14, paddingTop: 16, paddingBottom: 32 }}
      >
        <View className={cn('bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800', cardClassName)}>
          {back ? (
            <Pressable
              onPress={onBack || (() => navigate(-1))}
              hitSlop={10}
              accessibilityLabel="Go Back"
              className="absolute left-4 top-4 z-10 p-1 rounded-full"
            >
              <ArrowLeft size={18} color={colorScheme === 'dark' ? '#A1A1AA' : '#6B7280'} />
            </Pressable>
          ) : null}
          {children}
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

export default AuthLayout;
