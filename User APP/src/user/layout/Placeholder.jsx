import { Pressable, View } from 'react-native';
import { Construction } from 'lucide-react-native';
import { useLocation, useNavigate } from '../../router';
import { ROUTES } from '../../router/routes';
import { Text } from '../../kit/Text';

/**
 * Stands in for a web page not ported yet (development builds only: the
 * release check refuses to build while any remain).
 */
export function Placeholder() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const route = ROUTES.find((r) => r.path === pathname || r.aliases?.includes(pathname))
    || ROUTES.find((r) => pathname.startsWith(r.path.split('/:')[0]));
  return (
    <View className="flex-1 items-center justify-center bg-white px-8">
      <Construction size={40} color="#878787" />
      <Text className="text-lg font-extrabold mt-4 text-center">Coming to the app</Text>
      <Text className="text-[13px] text-text-secondary mt-2 text-center">{pathname}</Text>
      {route?.web ? <Text className="text-[11px] text-text-disabled mt-1 text-center">{route.web}.jsx</Text> : null}
      <Pressable onPress={() => navigate(-1)} className="mt-6 px-6 py-3 rounded-2xl bg-primary-500">
        <Text className="text-white font-bold">Go back</Text>
      </Pressable>
    </View>
  );
}

export default Placeholder;
