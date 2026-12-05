#!/usr/bin/env node
/**
 * Copies the storefront's legal and policy texts from the web pages into
 * src/user/legal/content/*.json, word for word, so the app shows exactly what
 * the website shows. Run again whenever a policy page changes on the web:
 *
 *   node scripts/extract-legal.js
 *
 * Each web page keeps its text in top-level literals inside the component
 * (`const sections = [...]`, `const content = \`...\``); those are evaluated
 * as-is. Header, intro and footer lines come from the page's JSX text.
 */
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const generate = require('@babel/generator').default;

const WEB = path.join(__dirname, '..', '..', 'frontend', 'src', 'modules', 'UserApp', 'pages');
const OUT = path.join(__dirname, '..', 'src', 'user', 'legal', 'content');
const PAGES = ['PrivacyPolicy', 'TermsConditions', 'UserAgreement', 'ReturnPolicy', 'WarrantyPolicy',
  'ShippingDeliveryPolicy', 'BusinessOnboardingPolicy', 'ExecutionAcceptancePolicy', 'AboutUs'];

/** Plain-data literals (arrays, objects, strings) declared in the component body. */
function literals(ast, src) {
  const out = {};
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    // `isB2BUser ? [...] : [...]` keeps both texts, chosen at render time.
    if (node.type === 'VariableDeclarator' && node.init?.type === 'ConditionalExpression'
      && node.init.consequent.type === 'ArrayExpression' && node.init.alternate.type === 'ArrayExpression') {
      const ev = (n) => new Function(`"use strict"; return (${generate(n).code});`)();
      out[node.id.name] = { whenB2B: ev(node.init.consequent), whenRetail: ev(node.init.alternate) };
    }
    if (node.type === 'VariableDeclarator' && node.init
      && ['ArrayExpression', 'ObjectExpression', 'TemplateLiteral', 'StringLiteral'].includes(node.init.type)) {
      const code = generate(node.init).code;
      try {
        // Literals only: icon components referenced inside become undefined.
        const value = new Function('Proxy', `"use strict"; return (${code});`)();
        out[node.id.name] = value;
      } catch {
        try {
          const names = [...new Set(code.match(/\b[A-Z][A-Za-z0-9]+\b/g) || [])].filter((n) => !/^(JSON|Math|Date)$/.test(n));
          const value = new Function(...names, `"use strict"; return (${code});`)(...names.map((n) => n));
          out[node.id.name] = value;
        } catch { /* not plain data */ }
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v.type === 'string') visit(v);
    }
  };
  visit(ast.program);
  return out;
}

/** The visible JSX text, in order (headings, paragraphs), for header/intro/footer. */
function jsxTexts(ast) {
  const texts = [];
  const visit = (node, tag) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'JSXElement') {
      const name = node.openingElement.name.name || '';
      const own = node.children.filter((c) => c.type === 'JSXText' || (c.type === 'JSXExpressionContainer' && c.expression.type === 'StringLiteral'))
        .map((c) => (c.type === 'JSXText' ? c.value : c.expression.value)).join('').replace(/\s+/g, ' ').trim();
      if (own && /^(h1|h2|h3|h4|p|span|a|li|strong)$/.test(name)) texts.push({ tag: name, text: own });
      node.children.forEach((c) => visit(c, name));
      return;
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach((x) => visit(x, tag)); else if (v && typeof v.type === 'string') visit(v, tag);
    }
  };
  visit(ast.program);
  return texts;
}

fs.mkdirSync(OUT, { recursive: true });
for (const page of PAGES) {
  const src = fs.readFileSync(path.join(WEB, `${page}.jsx`), 'utf8');
  const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const data = { page, literals: literals(ast, src), texts: jsxTexts(ast) };
  if (process.argv.includes('--raw')) fs.writeFileSync(path.join(OUT, `${page}.raw.json`), JSON.stringify(data, null, 1));
  // What the app renders: the retail and business section lists (same list when the page has one).
  const L = data.literals;
  const pick = (v) => (Array.isArray(v) ? v.map(({ title, content }) => ({ title, content })) : null);
  let retail = null;
  let b2b = null;
  if (L.sections?.whenB2B) { retail = pick(L.sections.whenRetail); b2b = pick(L.sections.whenB2B); }
  else { retail = pick(L.sections) || pick(L.b2bSections); b2b = pick(L.b2bSections) || retail; }
  if (retail) fs.writeFileSync(path.join(OUT, `${page}.json`), JSON.stringify(retail === b2b ? { retail } : { retail, b2b }));
  const lits = Object.entries(data.literals).map(([k, v]) => `${k}:${Array.isArray(v) ? `array(${v.length})` : typeof v}`).join(' ');
  console.log(page.padEnd(28), lits, '| texts', data.texts.length);
}

/* The Policies Hub (PortalPoliciesHub.jsx): its own extra policy texts and the
   retail / business policy lists (icons are kept as their react-icons names). */
{
  const src = fs.readFileSync(path.join(WEB, 'PortalPoliciesHub.jsx'), 'utf8');
  const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const L = literals(ast, src);
  const lists = (arr) => arr.map((p) => ({ ...p, icon: typeof p.icon === 'string' ? p.icon : String(p.icon || 'FiFileText') }));
  fs.writeFileSync(path.join(OUT, 'PoliciesHub.json'), JSON.stringify({
    extra: L.extraPolicyContents, b2c: lists(L.B2C_POLICIES), b2b: lists(L.B2B_POLICIES),
  }));
  console.log('PoliciesHub'.padEnd(28), Object.keys(L.extraPolicyContents || {}).join(','), '| b2c', L.B2C_POLICIES?.length, 'b2b', L.B2B_POLICIES?.length);
}
