import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import api from '../../services/api';
import { publishNotificationCount } from '../../services/notificationEvents';

export default function NotificationsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async ({ markAsRead = false, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      if (markAsRead) {
        await api.post('/notifications/read-all');
        publishNotificationCount(0);
      }
      const { data } = await api.get('/notifications');
      setItems(data);
      const { data: countData } = await api.get('/notifications/unread-count');
      publishNotificationCount(countData.unread_count || 0);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load notifications.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let requestInFlight = true;
    const refreshWhenVisible = () => {
      if (!active || requestInFlight || document.visibilityState !== 'visible') return;
      requestInFlight = true;
      loadNotifications({ silent: true }).finally(() => { requestInFlight = false; });
    };
    loadNotifications({ markAsRead: true }).finally(() => { requestInFlight = false; });
    const timer = window.setInterval(refreshWhenVisible, 15000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [loadNotifications]);

  const markRead = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      await loadNotifications();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update this notification.');
    }
  };

  const markAllRead = async () => {
    await loadNotifications({ markAsRead: true });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Notifications</h1>
          <p className="page-subtitle">Assignments, account approvals, deadlines, and system updates</p>
        </div>
        {items.some((item) => !item.is_read) && (
          <button type="button" className="btn btn-secondary" onClick={markAllRead}>
            <CheckCheck size={16} /> Mark All Read
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {loading ? (
          <div>Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <Bell size={28} style={{ marginBottom: 8, opacity: 0.5 }} />
            <div>You have no notifications yet.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((n) => (
              <div
                key={n.id}
                style={{
                  padding: 14,
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-color)',
                  background: n.is_read ? 'var(--bg-surface)' : 'var(--primary-soft)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{n.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{n.message}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {new Date(n.created_at).toLocaleString()}
                  </div>
                </div>
                {!n.is_read && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => markRead(n.id)}>
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
