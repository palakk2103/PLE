import { useParams } from 'react-router-dom';
import { MultiRfqList, MultiRfqDetail } from '../../../../shared/components/multiRfq/MultiRfqViews';

export const VendorMultiRFQs = () => (
  <MultiRfqList
    role="seller"
    detailBase="/vendor/multi-rfqs"
    title="Multi-item RFQs"
    subtitle="Business buyers requesting quotations for several products at once. You see only the lines for your products."
  />
);

export const VendorMultiRFQDetail = () => {
  const { id } = useParams();
  return <MultiRfqDetail role="seller" id={id} backPath="/vendor/multi-rfqs" poLink={() => '/vendor/b2b-enquiries/orders'} />;
};
