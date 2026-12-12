import { View } from 'react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { VendorShell } from '../layout/VendorShell';
import { MultiRfqListView, MultiRfqDetailView } from '../../shared/components/multiRfq/MultiRfqViews';

/** Port of Vendor/pages/multiRfq/VendorMultiRFQs.jsx: only the lines routed to this vendor (all lines when authorised for the package). */
export function VendorMultiRFQs() {
  const navigate = useNavigate();
  return (
    <VendorShell title="Multi-item RFQs">
      <View className="gap-3">
        <Text className="text-sm text-gray-500">Business buyers requesting quotations for several products at once. You see only the lines for your products.</Text>
        <MultiRfqListView role="seller" onOpen={(id) => navigate(`/vendor/multi-rfqs/${id}`)} />
      </View>
    </VendorShell>
  );
}

export function VendorMultiRFQDetail() {
  const { id } = useParams();
  return (
    <VendorShell title="Multi-item RFQ" back>
      <MultiRfqDetailView role="seller" id={id} />
    </VendorShell>
  );
}

export default VendorMultiRFQs;
