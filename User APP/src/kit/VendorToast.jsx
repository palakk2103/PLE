import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { CheckCircle, AlertTriangle, XCircle, Info, X } from 'lucide-react-native';
import { Text } from './Text';
import { ToastContext } from './toastContext';
import { colors } from '../theme/colors';
import { floatShadow } from './shadow';

/**
 * One toast host for the whole app: a centred dark pill that floats above the
 * bottom nav (or the sticky action bar).
 */

const ICONS = {
  success: CheckCircle,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
};

const TONE = {
  success: colors.success,
  warning: colors.warning,
  error: colors.error,
  info: colors.accentTeal,
};

export function VendorToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback(({ message, type = 'success', duration = 3500 } = {}) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type, duration }]);
    return id;
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ addToast, removeToast, toasts }}>
      {children}
    </ToastContext.Provider>
  );
}

/** Where the toasts render. The shell places it; `bottom` is the offset in px. */
export function VendorToastHost({ bottom = 96 }) {
  const ctx = useContext(ToastContext);
  if (!ctx || !ctx.toasts.length) return null;
  return (
    <View
      pointerEvents="box-none"
      className="absolute left-0 right-0 z-[90] items-center gap-2 px-4"
      style={{ bottom, elevation: 90 }}
    >
      {ctx.toasts.map((t) => <ToastPill key={t.id} toast={t} onRemove={ctx.removeToast} />)}
    </View>
  );
}

function ToastPill({ toast, onRemove }) {
  const anim = useRef(new Animated.Value(0)).current;

  const hide = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: 300, useNativeDriver: true }).start();
    setTimeout(() => onRemove(toast.id), 400);
  }, [anim, onRemove, toast.id]);

  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 300, useNativeDriver: true }).start();
    const t = setTimeout(hide, toast.duration);
    return () => clearTimeout(t);
  }, [anim, hide, toast.duration]);

  const Icon = ICONS[toast.type] || Info;

  return (
    <Animated.View
      accessibilityRole="alert"
      style={[
        { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }], maxWidth: '100%' },
        floatShadow,
      ]}
    >
      <View className="flex-row items-center gap-2.5 bg-text-primary rounded-full pl-4 pr-2 py-2">
        <Icon size={18} color={TONE[toast.type] || colors.accentTeal} />
        <Text className="text-[13px] font-semibold text-white flex-shrink">{toast.message}</Text>
        <Pressable
          accessibilityLabel="Dismiss"
          onPress={hide}
          className="w-8 h-8 rounded-full items-center justify-center"
        >
          <X size={14} color="rgba(255,255,255,0.7)" />
        </Pressable>
      </View>
    </Animated.View>
  );
}

export default VendorToastProvider;
