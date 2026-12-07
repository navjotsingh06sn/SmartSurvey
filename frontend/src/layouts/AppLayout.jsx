import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clipboard,
  Compass,
  LayoutDashboard,
  Leaf,
  LogOut,
  Map,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shield,
  Sun,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import api from '../services/api';
import { NOTIFICATION_COUNT_CHANGED } from '../services/notificationEvents';

const ROUTE_LABELS = {
  dashboard: 'Dashboard',
  surveys: 'Surveys',
  responses: 'Response Review',
  builder: 'Survey Builder',
  assignments: 'Assignments',
  field: 'Field Workspace',
  'live-map': 'Live Field Map',
  analytics: 'Analytics & PDF',
  teams: 'Teams & Access',
  notifications: 'Notifications',
  users: 'Users & Approvals',
  profile: 'Settings',
};

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    const fetchUnread = async () => {
      if (
        !active ||
        requestInFlight ||
        document.visibilityState !== 'visible' ||
        location.pathname === '/notifications'
      ) return;
      requestInFlight = true;
      try {
        const { data } = await api.get('/notifications/unread-count');
        if (active) setUnreadCount(data.unread_count || 0);
      } catch {
        // Ignore transient polling errors
      } finally {
        requestInFlight = false;
      }
    };
    const handleCountChanged = (event) => {
      if (active) setUnreadCount(event.detail?.unreadCount || 0);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') fetchUnread();
    };
    fetchUnread();
    const timer = setInterval(fetchUnread, 15000);
    window.addEventListener(NOTIFICATION_COUNT_CHANGED, handleCountChanged);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener(NOTIFICATION_COUNT_CHANGED, handleCountChanged);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navGroups = useMemo(
    () =>
      [
        {
          label: 'Overview',
          items: [
            { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'surveyor', 'collaborator'] },
            { to: '/analytics', label: 'Analytics & PDF', icon: BarChart3, roles: ['admin', 'collaborator'] },
            { to: '/responses', label: 'Response Review', icon: Clipboard, roles: ['admin'] },
          ],
        },
        {
          label: 'Field Operations',
          items: [
            { to: '/surveys', label: 'Surveys', icon: ClipboardList, roles: ['admin', 'surveyor', 'collaborator'] },
            { to: '/assignments', label: 'Assignments', icon: ClipboardCheck, roles: ['admin', 'surveyor'] },
            { to: '/field', label: 'Field Work', icon: Compass, roles: ['surveyor'] },
            { to: '/live-map', label: 'Live Field Map', icon: Map, roles: ['admin', 'collaborator'] },
          ],
        },
        {
          label: 'Administration',
          items: [
            { to: '/teams', label: 'Teams & Access', icon: Shield, roles: ['admin', 'surveyor', 'collaborator'] },
            { to: '/users', label: 'Users & Approvals', icon: Users, roles: ['admin'] },
            { to: '/notifications', label: 'Notifications', icon: Bell, roles: ['admin', 'surveyor', 'collaborator'] },
            { to: '/profile', label: 'Settings', icon: UserCircle, roles: ['admin', 'surveyor', 'collaborator'] },
          ],
        },
      ]
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => item.roles.includes(user?.role)),
        }))
        .filter((group) => group.items.length > 0),
    [user?.role]
  );

  const breadcrumbs = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);
    return parts
      .filter((p) => !/^[0-9a-f-]{20,}$/i.test(p))
      .map((part) => ROUTE_LABELS[part] || part);
  }, [location.pathname]);

  const handleGlobalSearch = (e) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    const allItems = navGroups.flatMap((g) => g.items);
    const match = allItems.find((item) => item.label.toLowerCase().includes(q));
    if (match) {
      navigate(match.to);
      setSearchQuery('');
      return;
    }
    navigate('/surveys');
    setSearchQuery('');
  };

  const displayName = user?.profile?.full_name || user?.email || 'User';
  const initials = displayName
    .split(/[\s@]+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="app-shell">
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <Leaf size={18} />
          </div>
          {!collapsed && (
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">SmartSurvey</div>
              <div className="brand-sub">Emerald Field Suite</div>
            </div>
          )}
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
          <button
            type="button"
            className="mobile-menu-btn"
            style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {navGroups.map((group) => (
            <div key={group.label} className="nav-group">
              {!collapsed && <div className="nav-group-label">{group.label}</div>}
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                    onClick={() => setSidebarOpen(false)}
                  >
                    <Icon size={18} />
                    {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
                    {item.to === '/notifications' && unreadCount > 0 && (
                      <span className={collapsed ? 'notification-sidebar-dot' : 'badge badge-danger'}>
                        {!collapsed && (unreadCount > 99 ? '99+' : unreadCount)}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-card">
            <div className="avatar-circle">{initials}</div>
            {!collapsed && (
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {displayName}
                </div>
                <div style={{ fontSize: 11, color: 'rgba(230, 243, 250, 0.72)', textTransform: 'capitalize' }}>
                  {user?.role}
                </div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                width: '100%',
                marginTop: 8,
                background: 'rgba(255,255,255,0.1)',
                color: '#fff',
                borderColor: 'rgba(255,255,255,0.16)',
              }}
              onClick={handleLogout}
            >
              <LogOut size={14} />
              Sign Out
            </button>
          )}
        </div>
      </aside>

      <div className={`main-area ${collapsed ? 'sidebar-collapsed' : ''}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>

            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <Link to="/dashboard" style={{ color: 'var(--text-muted)' }}>
                SmartSurvey
              </Link>
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ChevronRight size={14} />
                  <span className={idx === breadcrumbs.length - 1 ? 'breadcrumb-current' : ''}>
                    {crumb}
                  </span>
                </span>
              ))}
            </nav>
          </div>

          <div className="topbar-actions">
            <form className="topbar-search" onSubmit={handleGlobalSearch}>
              <Search size={15} className="topbar-search-icon" />
              <input
                type="search"
                placeholder="Jump to page (e.g. Surveys, Map)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Global search"
              />
            </form>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            <Link
              to="/notifications"
              className="icon-btn"
              title={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            >
              <Bell size={16} />
              {unreadCount > 0 && <span className="notif-dot">{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </Link>

            <div style={{ position: 'relative' }} ref={profileMenuRef}>
              <button
                type="button"
                className="avatar-btn"
                onClick={() => setProfileMenuOpen((o) => !o)}
                aria-expanded={profileMenuOpen}
              >
                <span className="avatar-circle">{initials}</span>
                <span style={{ textTransform: 'capitalize' }}>{user?.role}</span>
                <ChevronDown size={14} />
              </button>

              {profileMenuOpen && (
                <div className="dropdown-menu">
                  <div style={{ padding: '6px 10px 8px', borderBottom: '1px solid var(--border-color)', marginBottom: 4 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{displayName}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{user?.email}</div>
                  </div>
                  <Link
                    to="/profile"
                    className="dropdown-item"
                    onClick={() => setProfileMenuOpen(false)}
                  >
                    <UserCircle size={15} /> Settings
                  </Link>
                  <Link
                    to="/notifications"
                    className="dropdown-item"
                    onClick={() => setProfileMenuOpen(false)}
                  >
                    <Bell size={15} /> Notifications
                  </Link>
                  <button
                    type="button"
                    className="dropdown-item"
                    style={{ color: 'var(--status-overdue)' }}
                    onClick={handleLogout}
                  >
                    <LogOut size={15} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
