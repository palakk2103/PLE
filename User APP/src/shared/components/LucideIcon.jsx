import * as Lucide from 'lucide-react-native';

/**
 * Port of shared/components/LucideIcon.jsx: an icon by its Lucide name (the
 * admin stores category icons as names). Unknown names show a package icon.
 */
const LucideIcon = ({ name, ...props }) => {
  const Icon = (name && Lucide[name]) || Lucide.Package;
  return <Icon {...props} />;
};

export default LucideIcon;
