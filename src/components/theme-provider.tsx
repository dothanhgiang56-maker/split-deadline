"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";

type Theme = "light" | "dark";

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");
  const transitionTimer = useRef<number | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("study-planner-theme") as Theme | null;
    if (saved === "dark" || saved === "light") {
      setThemeState(saved);
      document.documentElement.classList.toggle("dark", saved === "dark");
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      setThemeState("dark");
      document.documentElement.classList.add("dark");
    }
  }, []);

  useEffect(() => () => {
    if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    document.documentElement.classList.remove("theme-transitioning");
  }, []);

  const setTheme = (next: Theme) => {
    const root = document.documentElement;
    const isChanging = root.classList.contains("dark") !== (next === "dark");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!isChanging) {
      setThemeState(next);
      window.localStorage.setItem("study-planner-theme", next);
      return;
    }

    if (transitionTimer.current !== null) {
      window.clearTimeout(transitionTimer.current);
      transitionTimer.current = null;
    }

    if (!reduceMotion) {
      root.classList.add("theme-transitioning");
      // Apply the transition styles before changing the theme colors.
      void root.offsetWidth;
      transitionTimer.current = window.setTimeout(() => {
        root.classList.remove("theme-transitioning");
        transitionTimer.current = null;
      }, 500);
    } else {
      root.classList.remove("theme-transitioning");
    }

    setThemeState(next);
    window.localStorage.setItem("study-planner-theme", next);
    root.classList.toggle("dark", next === "dark");
  };

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
