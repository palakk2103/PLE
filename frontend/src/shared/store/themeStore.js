import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

// Everything changes colour in one frame; per-element transitions made the switch flicker.
const applyTheme = (theme) => {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.classList.toggle("dark", theme === "dark");
  window.getComputedStyle(root).opacity; // apply the new colours while transitions are off
  window.setTimeout(() => root.classList.remove("theme-switching"), 50);
};

const getInitialTheme = () => {
  if (typeof window === "undefined") return "light";
  try {
    const storage = localStorage.getItem("theme-storage");
    if (storage) {
      const parsed = JSON.parse(storage);
      if (parsed?.state?.theme === "dark" || parsed?.state?.theme === "light") {
        return parsed.state.theme;
      }
    }
  } catch (e) {}
  return "light";
};

// Immediate sync on load
if (typeof document !== "undefined") {
  const currentTheme = getInitialTheme();
  if (currentTheme === "dark") {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }
}

export const useThemeStore = create(
  persist(
    (set) => ({
      theme: getInitialTheme(),
      toggleTheme: () =>
        set((state) => {
          const newTheme = state.theme === "light" ? "dark" : "light";
          applyTheme(newTheme);
          return { theme: newTheme };
        }),
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
    }),
    {
      name: "theme-storage",
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        if (typeof document !== 'undefined' && state?.theme) {
          if (state.theme === 'dark') {
            document.documentElement.classList.add('dark');
          } else {
            document.documentElement.classList.remove('dark');
          }
        }
      },
    }
  )
);
