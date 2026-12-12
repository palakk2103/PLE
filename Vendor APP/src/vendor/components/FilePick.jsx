import { Pressable, View } from 'react-native';
import { Upload, FileText, X } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { pickDocument } from '../../kit/form';

const DEFAULT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * The web's `<input type="file">` with its checks (PDF / JPG / PNG, 10 MB):
 * opens the system picker and hands back `{ uri, name, type, size }`.
 */
export function FilePick({ label, required, hint = 'Accepted formats: PDF, JPG, JPEG, PNG (Max size: 10MB)', file, onChange, types = DEFAULT_TYPES, note }) {
  const choose = async () => {
    try {
      const f = await pickDocument(types);
      if (!f) return;
      const ext = String(f.name || '').split('.').pop().toLowerCase();
      if (!types.includes(f.type) && !['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
        toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
        return;
      }
      if (f.size > MAX_BYTES) {
        toast.error('File size exceeds the 10MB limit.');
        return;
      }
      onChange(f);
    } catch {
      toast.error('Could not open that file.');
    }
  };

  return (
    <View>
      {label ? (
        <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">
          {label}{required ? <Text className="text-red-500"> *</Text> : null}
        </Text>
      ) : null}
      {note ? <Text className="text-[11px] text-gray-500 mb-1.5">{note}</Text> : null}
      {file ? (
        <View className="flex-row items-center gap-2.5 p-3 rounded-xl border border-green-200 dark:border-green-800/40 bg-green-50 dark:bg-green-950/20">
          <FileText size={18} color="#15803D" />
          <View className="flex-1 min-w-0">
            <Text className="text-xs font-semibold text-gray-800 dark:text-gray-100" numberOfLines={1}>{file.name}</Text>
            <Text className="text-[10px] text-gray-500">{(Number(file.size || 0) / (1024 * 1024)).toFixed(2)} MB</Text>
          </View>
          <Pressable onPress={choose} hitSlop={6}><Text className="text-xs font-bold text-[#AE020B]">Replace</Text></Pressable>
          <Pressable onPress={() => onChange(null)} hitSlop={6} accessibilityLabel="Remove file"><X size={16} color="#6B7280" /></Pressable>
        </View>
      ) : (
        <Pressable onPress={choose} className="flex-row items-center justify-center gap-2 p-3.5 rounded-xl border-2 border-dashed border-gray-300 dark:border-zinc-700 bg-gray-50 dark:bg-zinc-900">
          <Upload size={16} color="#6B7280" />
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">Choose file</Text>
        </Pressable>
      )}
      {hint ? <Text className="text-[10px] text-gray-400 mt-1">{hint}</Text> : null}
    </View>
  );
}

export default FilePick;
