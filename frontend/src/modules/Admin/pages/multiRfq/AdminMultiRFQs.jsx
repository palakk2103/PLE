import { useParams } from 'react-router-dom';
import { MultiRfqList, MultiRfqDetail } from '../../../../shared/components/multiRfq/MultiRfqViews';

export const AdminMultiRFQs = () => (
  <MultiRfqList
    role="admin"
    detailBase="/ple-ops-desk/multi-rfqs"
    title="Multi-item RFQs"
    subtitle="Monitor every multi-item RFQ. Vendors quote their own lines; PLE quotes the lines of PLE-owned products."
    adminPleFilter
  />
);

export const AdminMultiRFQDetail = () => {
  const { id } = useParams();
  return <MultiRfqDetail role="admin" id={id} backPath="/ple-ops-desk/multi-rfqs" />;
};
