import { Bell, Menu, Search, ShieldCheck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

export const Topbar = ({ onMenuClick }) => {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 md:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 text-slate-700 md:hidden"
          aria-label="Open navigation"
        >
          <Menu size={20} />
        </button>
        <div className="hidden h-10 min-w-72 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 text-slate-500 md:flex">
          <Search size={18} />
          <span className="text-sm">Search reports, rules, documents</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 text-slate-700"
          aria-label="Notifications"
        >
          <Bell size={18} />
        </button>
        <div className="flex items-center gap-3 border-l border-slate-200 pl-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold text-slate-950">{user?.name}</p>
            <p className="text-xs text-slate-500">{user?.role}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-700 text-white">
            <ShieldCheck size={20} />
          </div>
        </div>
      </div>
    </header>
  );
};
