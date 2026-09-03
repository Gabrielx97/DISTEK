import { useState } from "react";
import {
  Sparkles,
  LayoutDashboard,
  Clock3,
  Users,
  BarChart3,
  Settings,
  Bell,
  ChevronDown,
  Search,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface TopNavProps {
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  pendingCount?: number;
}

export function TopNav({
  activeTab = "Painel",
  onTabChange,
  pendingCount = 18,
}: TopNavProps) {
  const [currentTab, setCurrentTab] = useState(activeTab);

  const navItems = [
    { label: "Painel", icon: LayoutDashboard },
    { label: "Follow-ups", icon: Clock3, badge: pendingCount },
    { label: "Clientes", icon: Users },
    { label: "Relatórios", icon: BarChart3 },
    { label: "Configurações", icon: Settings },
  ];

  const handleSelectTab = (label: string) => {
    setCurrentTab(label);
    if (onTabChange) onTabChange(label);
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Logo */}
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-2.5 cursor-pointer group">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center shadow-md shadow-blue-500/20 group-hover:scale-105 transition-transform">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-base tracking-tight text-slate-900">
                  FollowUp
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-600 border border-blue-200/60">
                  IA
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Navigation Menu */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const isActive = currentTab === item.label;
              return (
                <button
                  key={item.label}
                  onClick={() => handleSelectTab(item.label)}
                  className={`relative px-3.5 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${
                    isActive
                      ? "text-blue-600 bg-blue-50/80 font-semibold shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
                  }`}
                >
                  <item.icon className={`h-4 w-4 ${isActive ? "text-blue-600" : "text-slate-400"}`} />
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`text-[11px] font-semibold px-1.5 py-0.2 rounded-full ${
                        isActive
                          ? "bg-blue-600 text-white"
                          : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Actions & Salesperson Profile */}
        <div className="flex items-center gap-3 sm:gap-4">
          {/* Notification Button */}
          <Button
            variant="ghost"
            size="icon"
            className="relative rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 h-9 w-9"
          >
            <Bell className="h-4 w-4" />
            <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-blue-600 ring-2 ring-white" />
          </Button>

          <div className="h-5 w-px bg-slate-200" />

          {/* Salesperson Profile Card */}
          <div className="flex items-center gap-3 pl-1 pr-2 py-1 rounded-xl hover:bg-slate-100/60 transition-colors cursor-pointer group">
            <div className="relative">
              <Avatar className="h-9 w-9 ring-2 ring-blue-500/20 shadow-xs">
                <AvatarImage
                  src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80"
                  alt="Vendedor"
                />
                <AvatarFallback className="bg-blue-600 text-white font-semibold text-xs">
                  TS
                </AvatarFallback>
              </Avatar>
              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
            </div>
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-sm font-semibold text-slate-900 leading-tight">
                Thiago Silva
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                Vendedor • Comercial
              </span>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-600 transition-colors hidden sm:block" />
          </div>
        </div>
      </div>
    </header>
  );
}
