import { ProductRequestHistory } from '../requests/ProductRequestHistory';
import { ProductRequestForm } from '../requests/ProductRequestForm';
import { ProductRequestDetail } from '../requests/ProductRequestDetail';
import { B2BShell } from './B2BShell';

/** /b2b-dashboard/product-requests*: the user Source Now screens inside the dashboard layout, as on the web. */
export const B2BProductRequestHistory = () => <B2BShell scroll={false}><ProductRequestHistory /></B2BShell>;
export const B2BProductRequestForm = () => <B2BShell scroll={false}><ProductRequestForm /></B2BShell>;
export const B2BProductRequestDetail = () => <B2BShell scroll={false}><ProductRequestDetail /></B2BShell>;
