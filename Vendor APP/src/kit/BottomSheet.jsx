import { useEffect, useRef } from 'react';
import {
  Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, ChevronLeft } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { colors } from '../theme/colors';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { ScrollContext } from './ScrollContext';

/**
 * The partner app's sheet: grabber, title, close, a body that scrolls on its
 * own, and an optional footer that sits on the safe area.
 *
 * `fullScreen` turns it into a full-height page-style sheet (a Back chevron
 * instead of the grabber) for forms too long for a half sheet.
 *
 * Rendered into the root portal host, above the shell. The Android back
 * button closes the topmost sheet, as Escape does on the web.
 */
export function BottomSheet(props) {
  if (!props.open) return null;
  /*
   * Its own native window (a transparent Modal), not the root portal: the user
   * app opens sheets from inside other modals (a Select in the filter modal),
   * and only a native window stacks above those. Android's Back reaches the
   * Modal's onRequestClose, which closes the sheet like the backdrop does.
   */
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => props.onClose?.()}>
      <SheetBody {...props} />
    </Modal>
  );
}

function SheetBody({
  onClose,
  title,
  subtitle,
  children,
  footer,
  fullScreen = false,
  className,
  bodyClassName,
  hideClose = false,
  zIndex = 80,
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = usePrefersReducedMotion();

  const scrollRef = useRef(null);
  const fade = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const rise = useRef(new Animated.Value(reduced ? 0 : height)).current;

  useEffect(() => {
    if (reduced) return;
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(rise, { toValue: 0, duration: 280, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }),
    ]).start();
  }, [fade, rise, reduced]);

  // Back closes, like the backdrop does. A sheet that is busy (onClose
  // undefined) still swallows it, so Back cannot leave the screen behind it.

  const titleNode = typeof title === 'string'
    ? <Text className="text-lg font-bold text-text-primary" numberOfLines={fullScreen ? 1 : undefined}>{title}</Text>
    : title;

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex, elevation: zIndex }]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }]}
        />
      </Animated.View>

      <KeyboardAvoidingView behavior="padding" style={styles.dock} pointerEvents="box-none">
        <Animated.View
          style={[
            fullScreen ? { height: '100%', paddingTop: insets.top } : { maxHeight: '92%' },
            { transform: [{ translateY: rise }] },
          ]}
        >
          <View
            className={cn(
              'w-full bg-white flex-col',
              fullScreen ? 'h-full' : 'rounded-t-[28px]',
              className
            )}
            style={[styles.panelShadow, styles.shrink, !fullScreen && styles.panelClip]}
          >
            {fullScreen ? (
              <View className="flex-row items-center gap-2 px-2 h-14 border-b border-border-light">
                <Pressable
                  onPress={onClose}
                  accessibilityLabel="Back"
                  className="w-11 h-11 rounded-full items-center justify-center active:bg-bg-secondary"
                >
                  <ChevronLeft size={24} color={colors.textPrimary} />
                </Pressable>
                <View className="min-w-0 flex-1">
                  {titleNode}
                  {subtitle ? <Text className="text-xs text-text-secondary" numberOfLines={1}>{subtitle}</Text> : null}
                </View>
              </View>
            ) : (
              <View className="relative pt-3 px-5">
                <View className="self-center h-1.5 w-10 rounded-full bg-gray-200" />
                {(title || !hideClose) ? (
                  <View className="flex-row items-start gap-3 pt-3 pb-3">
                    <View className="min-w-0 flex-1">
                      {title ? titleNode : null}
                      {subtitle ? <Text className="text-xs text-text-secondary mt-1">{subtitle}</Text> : null}
                    </View>
                    {!hideClose && (
                      <Pressable
                        onPress={onClose}
                        accessibilityLabel="Close"
                        className="-mr-2 -mt-1 w-11 h-11 rounded-full items-center justify-center active:bg-bg-secondary"
                      >
                        <X size={20} color={colors.textSecondary} />
                      </Pressable>
                    )}
                  </View>
                ) : null}
              </View>
            )}

            <ScrollContext.Provider value={scrollRef}>
            <ScrollView
              ref={scrollRef}
              style={fullScreen ? styles.bodyFull : styles.bodyHalf}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerClassName={cn('px-5', fullScreen ? 'pt-4' : '', footer ? 'pb-4' : '', bodyClassName)}
              contentContainerStyle={footer ? undefined : { paddingBottom: 20 + insets.bottom }}
            >
              {children}
            </ScrollView>
            </ScrollContext.Provider>

            {footer ? (
              <View
                className="border-t border-border-light bg-white px-5 pt-3"
                style={{ paddingBottom: 12 + insets.bottom }}
              >
                {footer}
              </View>
            ) : null}
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { flex: 1, justifyContent: 'flex-end' },
  bodyHalf: { flexGrow: 0, flexShrink: 1 },
  bodyFull: { flex: 1 },
  shrink: { flexShrink: 1 },
  panelClip: { overflow: 'hidden' },
  panelShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 25,
    shadowOffset: { width: 0, height: -8 },
    elevation: 24,
  },
});

export default BottomSheet;
