// All class names prefixed nfy- to avoid colliding with the host page's own CSS.
export const WIDGET_STYLES = `
.nfy-widget {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 2147483647;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

.nfy-bell-button {
  position: relative;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  border: none;
  background: #1a1a2e;
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.nfy-bell-button:hover {
  background: #23233f;
}

.nfy-badge {
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 9px;
  background: #e5484d;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
}

.nfy-panel {
  position: absolute;
  bottom: 60px;
  right: 0;
  width: 320px;
  max-height: 420px;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.25);
  overflow: hidden;
}

.nfy-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid #f0f0f0;
  flex-shrink: 0;
}

.nfy-panel-title {
  font-size: 13px;
  font-weight: 600;
  color: #111827;
}

.nfy-panel-toggle {
  border: none;
  background: none;
  color: #6b7280;
  cursor: pointer;
  padding: 4px 6px;
  font-size: 14px;
  line-height: 1;
  border-radius: 6px;
}

.nfy-panel-toggle:hover {
  background: #f3f4f6;
  color: #111827;
}

.nfy-panel-body {
  overflow-y: auto;
}

.nfy-prefs {
  padding: 8px 16px;
}

.nfy-prefs-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
  cursor: pointer;
}

.nfy-prefs-label {
  font-size: 13px;
  color: #111827;
}

.nfy-empty {
  padding: 24px 16px;
  text-align: center;
  color: #6b7280;
  font-size: 13px;
}

.nfy-item {
  padding: 12px 16px;
  border-bottom: 1px solid #f0f0f0;
  cursor: pointer;
}

.nfy-item:last-child {
  border-bottom: none;
}

.nfy-item-unread {
  background: #f5f7ff;
}

.nfy-item-title {
  font-size: 13px;
  font-weight: 600;
  color: #111827;
  margin-bottom: 2px;
}

.nfy-item-body {
  font-size: 13px;
  color: #4b5563;
}

.nfy-item-link {
  display: inline-block;
  margin-top: 6px;
  font-size: 12px;
  color: #4f46e5;
  text-decoration: none;
}

.nfy-item-link:hover {
  text-decoration: underline;
}
`
