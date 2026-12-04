import { Pressable, View } from 'react-native';
import { RefreshCw, WifiOff, SearchX, CircleAlert } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { Spinner } from './Spinner';
import { colors } from '../theme/colors';
import { openUrl } from '../router';
import { useAuthStore } from '../shared/store/authStore';

/**
 * In-page failure block — friendly wording per failure (`classifyError`) and a retry.
 */

/** Map anything throwable to a variant + wording (web: `errorCopy.js`). */
export function classifyError(error) {
  // axios errors carry the status on `response`; no response at all is offline.
  const status = typeof error?.response?.status === 'number' ? error.response.status
    : typeof error?.status === 'number' ? error.status
      : error?.isAxiosError && !error?.response ? 0 : null;

  if (status === 0) {
    return {
      kind: 'offline',
      variant: 'offline',
      title: "Can't reach PLE",
      message: 'Your device looks offline. Check your connection and try again.',
      primary: 'Try again',
    };
  }

  if (status !== null && status >= 500) {
    return {
      kind: 'server',
      variant: 'offline',
      title: 'Our end is having a moment',
      message: "This one is on us, not you. We're on it — give it a few seconds and try again.",
      primary: 'Try again',
    };
  }

  if (status === 404) {
    return {
      kind: 'missing',
      variant: 'notFound',
      title: 'That went missing',
      message: "We couldn't find what you were looking for. It may have been removed.",
      primary: 'Go back',
    };
  }

  if (status === 401) {
    return {
      kind: 'auth',
      variant: 'notFound',
      title: 'You need to sign in',
      message: 'Your session ended. Sign in again to pick up where you left off.',
      primary: 'Sign in',
    };
  }

  /* 403 is "not yours", not "logged out": a lead or visit that was reassigned,
     or a screen this role cannot open. Calling it a sign-in problem made a
     reassignment look like being thrown out of the app. */
  if (status === 403) {
    return {
      kind: 'forbidden',
      variant: 'notFound',
      title: 'Not available to you',
      message: error?.message || 'This may have been reassigned to someone else.',
      primary: 'Try again',
    };
  }

  if (status === 429) {
    return {
      kind: 'rate',
      variant: 'offline',
      title: 'Slow down a moment',
      message: 'That was a lot of requests at once. Wait a few seconds before trying again.',
      primary: 'Try again',
    };
  }

  return {
    kind: 'crash',
    variant: 'crash',
    title: 'Something came undone',
    message: "This screen ran into a snag. Nothing you did caused it — let's try that again.",
    primary: 'Try again',
  };
}

const ART = { offline: WifiOff, notFound: SearchX, crash: CircleAlert };

export function ErrorArt({ variant = 'crash', size = 190 }) {
  const Icon = ART[variant] || CircleAlert;
  const box = Math.round(size * 0.55);
  return (
    <View style={{ width: box, height: box, borderRadius: box / 2 }} className="items-center justify-center bg-primary-50 mb-2">
      <Icon size={Math.round(box * 0.45)} color={colors.primaryMain} strokeWidth={1.8} />
    </View>
  );
}

export function ErrorState({
  error,
  onRetry,
  retrying = false,
  title,
  message,
  compact = false,
  className = '',
}) {
  const copy = classifyError(error);
  /* "Sign in" has to lead to sign-in; retrying a dead session only failed again. */
  const primaryAction = copy.kind === 'auth'
    ? () => { useAuthStore.getState().logout?.(); openUrl('/login', { reset: true }); }
    : onRetry;

  return (
    <View
      accessibilityRole="alert"
      className={cn('items-center justify-center w-full', compact ? 'py-7 px-5' : 'py-12 px-6', className)}
    >
      <ErrorArt variant={copy.variant} size={compact ? 96 : 138} />

      <Text className="mt-1 text-[15px] font-bold text-text-primary text-center">{title ?? copy.title}</Text>

      <Text className="mt-1.5 max-w-[270px] text-[12.5px] leading-[20px] text-text-secondary text-center">
        {message ?? copy.message}
      </Text>

      {primaryAction ? (
        <Pressable
          onPress={primaryAction}
          disabled={retrying}
          className={cn('mt-4 flex-row items-center gap-1.5 rounded-full bg-primary-light px-4 py-2 active:bg-primary-main/30', retrying && 'opacity-60')}
        >
          {retrying
            ? <Spinner size={13} color={colors.primaryDark} />
            : <RefreshCw size={13} strokeWidth={2.6} color={colors.primaryDark} />}
          <Text className="text-[12.5px] font-semibold text-primary-dark">{retrying ? 'Retrying…' : copy.primary}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Wraps ErrorState so a failed screen keeps its nav and can retry. */
export function ScreenError({ error, message, title, onRetry, retrying, className }) {
  return (
    <View className={cn('bg-white rounded-[20px] border border-border-light', className)}>
      <ErrorState
        error={typeof error === 'string' ? undefined : error}
        title={title}
        message={message ?? (typeof error === 'string' ? error : undefined)}
        onRetry={onRetry}
        retrying={retrying}
        compact
      />
    </View>
  );
}

export default ErrorState;
