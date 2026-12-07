import { SalesReport } from '../../../../shared/components/salesReport/SalesReport';

const AdminSalesReport = () => (
  <SalesReport
    role="admin"
    title="Seller Sales Report"
    subtitle="Every seller's sales across regular eStore orders, RFQs and SourceNow. PLE's own sales and PLE's internal purchases are shown separately and never counted as seller sales."
  />
);

export default AdminSalesReport;
