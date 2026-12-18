import { create } from "zustand";
import type { ThemeMode } from "@/types/app";

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.classList.toggle("dark", mode === "dark");
}

function getInitialTheme(): ThemeMode {
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem("nestdoor_theme") : null;
  if (saved === "light" || saved === "dark") return saved;
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  return prefersDark ? "dark" : "light";
}

const initialMode = getInitialTheme();
if (typeof document !== "undefined") {
  applyTheme(initialMode);
}

export const useThemeStore = create<ThemeState>((set) => ({
  mode: initialMode,
  setMode: (mode) => {
    localStorage.setItem("nestdoor_theme", mode);
    applyTheme(mode);
    set({ mode });
  },
}));
