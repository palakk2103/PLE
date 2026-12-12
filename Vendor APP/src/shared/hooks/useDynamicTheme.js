/**
 * The web paints the admin-chosen theme colours onto CSS variables. React
 * Native has no CSS variables, and the storefront's colours are fixed in
 * tailwind.config.js, so this is a no-op kept for the settings store's import.
 */
export const applyThemeToDom = () => {};
export default function useDynamicTheme() {}
