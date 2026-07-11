import {
  Bot,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  Gavel,
  Home,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Settings2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const ROLES = {
  ADMIN: "Admin",
  AUDITOR: "Auditor",
  DATA_ENTRY: "Data Entry Operator",
};

const canAccess = (allowedRoles, role) =>
  !allowedRoles || allowedRoles.includes(role);

const navSections = [
  {
    items: [{ label: "Dashboard", path: "/dashboard", icon: Home }],
  },
  {
    label: "Financial Audit",
    icon: ClipboardList,
    roles: [ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY],
    children: [
      {
        label: "New Financial Audit",
        path: "/financial/new",
        roles: [ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY],
      },
      {
        label: "Financial Reports",
        path: "/financial/reports",
        roles: [ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY],
      },
      {
        label: "Objection Reports",
        path: "/financial/objection-reports",
        aliases: ["/financial/objectionable-data"],
        roles: [ROLES.ADMIN, ROLES.AUDITOR],
      },
    ],
  },
  {
    label: "Legal Audit",
    icon: Gavel,
    roles: [ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY],
    children: [
      {
        label: "New Legal Audit",
        path: "/legal/new",
        roles: [ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY],
      },
      {
        label: "Legal Reports",
        path: "/legal/reports",
        roles: [ROLES.ADMIN, ROLES.AUDITOR],
      },
      {
        label: "Objection Reports",
        path: "/legal/objection-reports",
        aliases: ["/legal/objectionable-data"],
        roles: [ROLES.ADMIN, ROLES.AUDITOR],
      },
    ],
  },
  {
    label: "Rules & Documents",
    icon: FileText,
    roles: [ROLES.ADMIN, ROLES.AUDITOR, ROLES.DATA_ENTRY],
    children: [
      { label: "Financial Rules", path: "/rules/financial" },
      { label: "Legal Rules", path: "/rules/legal" },
      { label: "Policy Framework", path: "/rules/policy-framework" },
      { label: "Document Types", path: "/rules/document-types" },
    ],
  },
  {
    items: [
      {
        label: "Agent Workflow",
        path: "/agent-workflow",
        icon: Bot,
        roles: [ROLES.ADMIN, ROLES.AUDITOR],
      },
      {
        label: "AI Providers",
        path: "/ai-providers",
        icon: Settings2,
        roles: [ROLES.ADMIN],
      },
      { label: "Users", path: "/users", icon: Users, roles: [ROLES.ADMIN] },
    ],
  },
];

const linkClass = ({ isActive }, collapsed) =>
  `flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition ${
    isActive
      ? "bg-[#263956] text-white"
      : "text-slate-100 hover:bg-[#1d2c45] hover:text-white"
  } ${collapsed ? "md:justify-center md:px-0" : ""}`;

export const Sidebar = ({ open, collapsed, onClose, onToggleCollapse }) => {
  const { logout, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [expandedSections, setExpandedSections] = useState({});

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const visibleSections = navSections
    .map((section) => {
      const visibleItems = section.items?.filter((item) =>
        canAccess(item.roles, user?.role),
      );
      const visibleChildren = section.children?.filter((item) =>
        canAccess(item.roles, user?.role),
      );

      return {
        ...section,
        items: visibleItems,
        children: visibleChildren,
      };
    })
    .filter((section) => {
      const hasItems = section.items?.length;
      const hasChildren = section.children?.length;
      return canAccess(section.roles, user?.role) && (hasItems || hasChildren);
    });

  const isItemActive = (item) =>
    [item.path, ...(item.aliases || [])].some(
      (path) =>
        location.pathname === path || location.pathname.startsWith(`${path}/`),
    );

  const isSectionActive = (section) =>
    section.children?.some((item) => isItemActive(item));

  const toggleSection = (label, expanded) => {
    setExpandedSections((current) => ({
      ...current,
      [label]: !expanded,
    }));
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-slate-950/30 md:hidden ${open ? "block" : "hidden"}`}
        onClick={onClose}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-[#1d2c45] bg-[#0f1726] transition-[transform,width] duration-200 md:static md:translate-x-0 ${
          collapsed ? "md:w-20" : "md:w-72"
        } ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div
          className={`flex h-16 items-center gap-3 border-b border-[#1d2c45] px-5 ${collapsed ? "md:px-3" : ""}`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#263956] text-white">
            <Scale size={21} />
          </div>
          <div className={`min-w-0 flex-1 ${collapsed ? "md:hidden" : ""}`}>
            <p className="text-sm font-semibold text-white">Audit Portal</p>
            <p className="text-xs text-slate-300">Audit Portal</p>
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-[#1d2c45] hover:text-white md:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4">
          {visibleSections.map((section, sectionIndex) => (
            <div key={section.label || sectionIndex} className="mb-4">
              {section.items?.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={onClose}
                    className={(state) => linkClass(state, collapsed)}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon size={18} />
                    <span className={collapsed ? "md:hidden" : ""}>
                      {item.label}
                    </span>
                  </NavLink>
                );
              })}

              {section.children
                ? (() => {
                    const SectionIcon = section.icon;
                    const active = isSectionActive(section);
                    const expanded = expandedSections[section.label] ?? active;

                    return (
                      <div className="mt-1">
                        <button
                          type="button"
                          onClick={() => toggleSection(section.label, expanded)}
                          className={`flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold transition ${
                            active
                              ? "text-white"
                              : "text-slate-100 hover:bg-[#1d2c45] hover:text-white"
                          } ${collapsed ? "md:justify-center md:px-0" : ""}`}
                          aria-expanded={expanded}
                          title={collapsed ? section.label : undefined}
                        >
                          <SectionIcon size={18} />
                          <span
                            className={`flex-1 text-left ${collapsed ? "md:hidden" : ""}`}
                          >
                            {section.label}
                          </span>
                          <span className={collapsed ? "md:hidden" : ""}>
                            {expanded ? (
                              <ChevronDown size={16} />
                            ) : (
                              <ChevronRight size={16} />
                            )}
                          </span>
                        </button>
                        <div
                          className={`ml-6 mt-1 space-y-1 border-l border-[#263956] pl-3 ${
                            expanded ? "block" : "hidden"
                          } ${collapsed ? "md:hidden" : ""}`}
                        >
                          {section.children.map((item) => (
                            <NavLink
                              key={item.path}
                              to={item.path}
                              onClick={onClose}
                              className={({ isActive }) =>
                                `block rounded-md px-3 py-2 text-sm font-medium ${
                                  isActive || isItemActive(item)
                                    ? "bg-[#263956] text-white"
                                    : "text-slate-300 hover:bg-[#1d2c45] hover:text-white"
                                }`
                              }
                            >
                              {item.label}
                            </NavLink>
                          ))}
                        </div>
                      </div>
                    );
                  })()
                : null}
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-[#1d2c45] p-3">
          <button
            type="button"
            onClick={handleLogout}
            className={`flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold text-slate-300 hover:bg-[#1d2c45] hover:text-white ${
              collapsed ? "md:justify-center md:px-0" : ""
            }`}
            title={collapsed ? "Logout" : undefined}
          >
            <LogOut size={18} />
            <span className={collapsed ? "md:hidden" : ""}>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
};
