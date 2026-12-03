import {
  Package,
  Warehouse,
  Users,
  BookOpen,
  Receipt,
  BarChart3,
  Settings,
  ShoppingCart,
  ChevronsLeft,
  ChevronsRight,
  HelpCircle
} from 'lucide-react';

const items = [
  { id: 'billing', label: 'Billing', icon: ShoppingCart },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'stock', label: 'Stock', icon: Warehouse },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'ledger', label: 'Ledger', icon: BookOpen },
  { id: 'sales', label: 'Sales', icon: Receipt },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings }
];

export default function Sidebar({ current, onNavigate, collapsed, onToggleCollapse, onOpenHelp }) {
  return (
    <aside
      className={`${collapsed ? 'w-[56px]' : 'w-[200px]'} shrink-0 bg-[#0b1220] text-white flex flex-col transition-all duration-200`}
    >
      {/* Brand + collapse */}
      <div
        className={`flex items-center border-b border-white/10 ${
          collapsed ? 'flex-col gap-2 px-1.5 py-3' : 'px-3 py-3 gap-2'
        }`}
      >
        {!collapsed ? (
          <div className="min-w-0 flex-1">
            <div className="text-white font-bold text-[15px] tracking-tight leading-none">Alif POS</div>
          </div>
        ) : null}

        <button
          type="button"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={onToggleCollapse}
          className={`group relative flex items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white/80 transition-all duration-150 hover:border-[#3b82f6]/50 hover:bg-[#1d4ed8] hover:text-white active:scale-95 ${
            collapsed ? 'h-9 w-9' : 'h-8 w-8 shrink-0'
          }`}
        >
          {collapsed ? (
            <ChevronsRight size={16} strokeWidth={2.25} className="text-white/90 group-hover:text-white" />
          ) : (
            <ChevronsLeft size={16} strokeWidth={2.25} className="text-white/90 group-hover:text-white" />
          )}
        </button>
      </div>

      <nav className={`flex-1 overflow-y-auto py-2 space-y-0.5 ${collapsed ? 'px-1.5' : 'px-2'}`}>
        {items.map((item) => {
          const Icon = item.icon;
          const active = current === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors
                ${collapsed ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2'}
                ${active
                  ? 'seg-active'
                  : 'text-white hover:bg-white/10 hover:text-white'}`}
            >
              <Icon size={17} className="shrink-0 text-white" strokeWidth={active ? 2.25 : 2} />
              {!collapsed && <span className="truncate text-left text-white">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className={`border-t border-white/10 py-2 ${collapsed ? 'px-1.5' : 'px-2'}`}>
        <button
          type="button"
          title="Help (F1)"
          onClick={onOpenHelp}
          className={`w-full flex items-center gap-2.5 rounded-lg text-[13px] text-white hover:bg-white/10 hover:text-white py-2
            ${collapsed ? 'justify-center px-0' : 'px-2.5'}`}
        >
          <HelpCircle size={17} className="text-white" />
          {!collapsed && <span className="text-white">Help</span>}
        </button>
      </div>
    </aside>
  );
}
