"use client";
import { Sun, Moon, Monitor } from "lucide-react";
import { useTheme } from "next-themes";
import { useAuthStore } from "@/store/authStore";

interface HeaderProps {
  title?: string;
}

export function Header({ title }: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const { user } = useAuthStore();

  const cycleTheme = () => {
    if (theme === "light") setTheme("dark");
    else if (theme === "dark") setTheme("system");
    else setTheme("light");
  };

  const ThemeIcon =
    theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;

  return (
    <header className="h-14 flex items-center justify-between px-6 border-b border-border bg-card">
      <div className="flex items-center gap-3">
        {title && <h1 className="text-lg font-semibold">{title}</h1>}
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={cycleTheme}
          className="p-2 rounded-lg hover:bg-muted transition-colors"
          title="Toggle theme"
        >
          <ThemeIcon className="w-4 h-4" />
        </button>
        {user && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-medium">
              {user.username?.[0]?.toUpperCase()}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
