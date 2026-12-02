export const NOTIFICATION_COUNT_CHANGED = 'smartsurvey:notification-count-changed';

export function publishNotificationCount(unreadCount) {
  window.dispatchEvent(
    new CustomEvent(NOTIFICATION_COUNT_CHANGED, {
      detail: { unreadCount: Math.max(0, Number(unreadCount) || 0) },
    })
  );
}
