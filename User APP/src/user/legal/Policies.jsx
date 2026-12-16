import { Briefcase, CheckSquare, FileText, RefreshCw, Shield, Truck, Users } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { Navigate } from '../../router';
import { LegalDoc, FooterNote, MailLink, TelLink, useIsB2BUser } from './LegalDoc';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { editable } from './published';

/**
 * The storefront's policy pages (UserApp/pages/*Policy.jsx and friends), with
 * their titles, intros and footers as the web renders them, and their section
 * texts from ./content (copied word for word by scripts/extract-legal.js).
 */
const content = {
  privacy: require('./content/PrivacyPolicy.json'),
  terms: require('./content/TermsConditions.json'),
  agreement: require('./content/UserAgreement.json'),
  returns: require('./content/ReturnPolicy.json'),
  warranty: require('./content/WarrantyPolicy.json'),
  shipping: require('./content/ShippingDeliveryPolicy.json'),
  onboarding: require('./content/BusinessOnboardingPolicy.json'),
  execution: require('./content/ExecutionAcceptancePolicy.json'),
};
const pick = (doc, b2b) => (b2b && doc.b2b ? doc.b2b : doc.retail);

export const PrivacyPolicy = editable({ slug: 'privacy' }, BuiltinPrivacyPolicy);

function BuiltinPrivacyPolicy() {
  const { isBusiness } = useBusinessBuyer();
  return (
    <LegalDoc
      icon={Shield}
      title="Privacy Policy"
      subtitle="Last updated: July 2026"
      introBold
      intro="This Privacy Policy explains how we collect, use, process, store, disclose, retain, and protect information obtained through our website, mobile application, business portal, and all other products, services, and digital platforms operated by Peoples League Of Electronics Private Limited."
      sections={content.privacy.retail}
      download={isBusiness}
      shareTitle={'Privacy Policy of Peoples League Of Electronics Private Limited ("PLE")'}
      footer={(
        <>
          <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300">Grievance Officer: Mohmmad Jain kankudti</Text>
          <FooterNote>Email: <MailLink to="peoplesleagueofelectronics@gmail.com" /> | Phone: <TelLink to="9513164326" /></FooterNote>
        </>
      )}
    />
  );
}

export const TermsConditions = editable({ slug: 'terms', b2bSlug: 'business-terms' }, BuiltinTermsConditions);

function BuiltinTermsConditions() {
  const b2b = useIsB2BUser();
  const { isBusiness } = useBusinessBuyer();
  return (
    <LegalDoc
      icon={FileText}
      title={b2b ? 'Business Terms & Conditions (B2B)' : 'Terms & Conditions'}
      subtitle={b2b ? 'Peoples League Of Electronics Private Limited | Version 1.0' : 'Last updated: June 2026'}
      intro={b2b
        ? 'Please read these Business Terms & Conditions (B2B) carefully before registering a business account, submitting quotations, or placing Purchase Orders on our B2B Platform.'
        : 'Please read these Terms and Conditions carefully before utilizing our applications or placing orders on our store.'}
      sections={pick(content.terms, b2b)}
      download={b2b || isBusiness}
      footer={<FooterNote>{b2b
        ? 'If you have questions about these Business Terms & Conditions, please contact our B2B legal desk at b2blegal@peoplesleagueofelectronics.com.'
        : 'If you have questions about these Terms, please reach out to our legal desk at support@peoplesleagueofelectronics.com.'}</FooterNote>}
    />
  );
}

export const UserAgreement = editable({ slug: 'user-agreement', b2bSlug: 'business-user-agreement' }, BuiltinUserAgreement);

function BuiltinUserAgreement() {
  const b2b = useIsB2BUser();
  return (
    <LegalDoc
      icon={Users}
      title="User Agreement"
      subtitle="Last updated: June 2026"
      intro="This Agreement details the rights, guidelines, and obligations for using our B2C customer portal, apps, and services."
      sections={content.agreement.retail}
      download={b2b}
      shareTitle="USER AGREEMENT - Peoples League Of Electronics Private Limited"
      footer={<FooterNote>{b2b
        ? 'If you have questions about this Business User Agreement, please contact our B2B legal desk at b2blegal@peoplesleagueofelectronics.com.'
        : 'If you have questions about this Agreement, please contact our support desk at support@peoplesleagueofelectronics.com.'}</FooterNote>}
    />
  );
}

export const ReturnPolicy = editable({ slug: 'return-policy', b2bSlug: 'business-return-policy' }, BuiltinReturnPolicy);

function BuiltinReturnPolicy() {
  const b2b = useIsB2BUser();
  return (
    <LegalDoc
      icon={RefreshCw}
      title={b2b ? 'Return Policy' : 'Return, Refund & Cancellation Policy'}
      subtitle="Last updated: July 2026"
      introBold
      intro={b2b
        ? 'We want you to be completely satisfied with your purchase. This Return Policy outlines our guidelines for returns, refunds, and product replacements.'
        : 'This Return, Refund & Cancellation Policy explains the circumstances under which Customers may request the return, replacement, exchange, refund, or cancellation of Products purchased through the Platform.'}
      sections={pick(content.returns, b2b)}
      download
      downloadLabel={b2b ? 'Download B2B Return Policy' : 'Download Policy'}
      footer={<FooterNote>If you have questions about our Return Policy, please reach out to our customer service desk at support@peoplesleagueofelectronics.com.</FooterNote>}
    />
  );
}

export const WarrantyPolicy = editable({ b2bSlug: 'business-warranty-policy' }, BuiltinWarrantyPolicy);

function BuiltinWarrantyPolicy() {
  // This document is the business policy; retail customers get the retail one.
  const b2b = useIsB2BUser();
  if (!b2b) return <Navigate to="/portal/policies/b2c?policy=warranty-policy" replace />;
  return (
    <LegalDoc
      icon={FileText}
      title="Warranty Policy"
      subtitle="Peoples League Of Electronics Private Limited | B2B Commercial Legal Framework"
      intro="This B2B Warranty Policy establishes the terms, conditions, procedures, and responsibilities governing warranty coverage for products supplied through the B2B Platform operated by Peoples League Of Electronics Private Limited."
      sections={content.warranty.retail}
      sectionIcon
      footer={<FooterNote>If you have questions about this B2B Policy, please reach out to our B2B legal desk at b2blegal@peoplesleagueofelectronics.com.</FooterNote>}
    />
  );
}

/** /cookie-policy opens the cookie document of the /legal/:type page. */
export function CookiePolicy() {
  return <Navigate to="/legal/cookie" replace />;
}

export const ShippingDeliveryPolicy = editable({ b2bSlug: 'business-shipping-policy' }, BuiltinShippingDeliveryPolicy);

function BuiltinShippingDeliveryPolicy() {
  // This document is the business policy; retail customers get the retail one.
  const b2b = useIsB2BUser();
  if (!b2b) return <Navigate to="/portal/policies/b2c?policy=shipping-policy" replace />;
  return (
    <LegalDoc
      icon={Truck}
      title="Shipping and Delivery Policy"
      subtitle="Peoples League Of Electronics Private Limited | B2B Legal Framework"
      intro="This Shipping & Delivery Policy establishes the terms, conditions, procedures, and responsibilities governing shipment, transportation, delivery, logistics, and fulfillment on the B2B Platform operated by Peoples League Of Electronics Private Limited."
      sections={content.shipping.retail}
      sectionIcon
      footer={<FooterNote>For legal inquiries regarding shipping & delivery, please contact Legal@plebusiness.com.</FooterNote>}
    />
  );
}

export const BusinessOnboardingPolicy = editable({ slug: 'business-onboarding' }, BuiltinBusinessOnboardingPolicy);

function BuiltinBusinessOnboardingPolicy() {
  return (
    <LegalDoc
      icon={Briefcase}
      title="Business Onboarding Policy"
      subtitle="Peoples League Of Electronics Private Limited • Terms & Conditions"
      intro="These Business Onboarding Terms & Conditions establish the legal framework governing the registration, verification, eligibility, documentation, account approval, and ongoing compliance obligations for B2B applicants and registered Business Users on the PLE Platform."
      sections={content.onboarding.retail}
      footer={<FooterNote>For questions regarding Business Onboarding or Verification, please contact our Compliance & Onboarding desk at <MailLink to="compliance@peoplesleagueofelectronics.com" /></FooterNote>}
    />
  );
}

export const ExecutionAcceptancePolicy = editable({ slug: 'execution-acceptance' }, BuiltinExecutionAcceptancePolicy);

function BuiltinExecutionAcceptancePolicy() {
  return (
    <LegalDoc
      icon={CheckSquare}
      title="Execution & Acceptance Policy"
      subtitle="Peoples League Of Electronics Private Limited | B2B Legal Framework"
      intro="This Execution & Acceptance Policy forms a binding commercial agreement for Business Users accessing or transacting on the B2B Platform of Peoples League Of Electronics Private Limited."
      sections={content.execution.retail}
      sectionIcon
      footer={<FooterNote>For legal inquiries regarding execution or acceptance, please contact Legal@plebusiness.com.</FooterNote>}
    />
  );
}
