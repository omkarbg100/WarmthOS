export const CATEGORIES = ['BLANKETS', 'CLOTHES', 'FOOD', 'MEDICINES', 'SHELTER'];
export const REGIONS = ['Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Kolkata', 'Hyderabad', 'Pune', 'Jaipur', 'Lucknow', 'Kanpur', 'Agra', 'Noida'];

export const ROLE_LABELS = {
  CITIZEN: 'Citizen',
  NGO: 'NGO Coordinator',
  VOLUNTEER: 'Volunteer',
  ADMIN: 'System Administrator',
};

export const STATUS_LABELS = {
  SUBMITTED: 'Submitted',
  AI_ANALYZED: 'AI analyzed',
  PENDING_APPROVAL: 'Pending approval',
  APPROVED: 'Approved',
  OPEN_FOR_CLAIM: 'Open for claim',
  ASSIGNED: 'Assigned',
  PICKED_UP: 'Picked up',
  IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  AVAILABLE: 'Available',
  BUSY: 'Busy',
  OFFLINE: 'Offline',
  VERIFIED: 'Verified',
  PENDING: 'Pending',
  OPEN: 'Open',
  RESOLVED: 'Resolved',
};

export function titleCase(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/(^|[\s_-])([a-z])/g, (_, prefix, letter) => `${prefix === '_' || prefix === '-' ? ' ' : prefix}${letter.toUpperCase()}`);
}

export function statusLabel(value) {
  return STATUS_LABELS[value] || titleCase(value || 'Unknown');
}

export function statusTone(status) {
  switch (status) {
    case 'DELIVERED':
    case 'VERIFIED':
    case 'AVAILABLE':
    case 'RESOLVED':
      return 'success';
    case 'PENDING_APPROVAL':
    case 'PENDING':
    case 'PICKED_UP':
    case 'BUSY':
      return 'warning';
    case 'OPEN_FOR_CLAIM':
    case 'ASSIGNED':
      return 'info';
    case 'IN_TRANSIT':
    case 'AI_ANALYZED':
      return 'indigo';
    case 'REJECTED':
    case 'CANCELLED':
    case 'OFFLINE':
      return 'danger';
    case 'SUBMITTED':
      return 'slate';
    default:
      return 'slate';
  }
}

export function urgencyTone(urgency) {
  if (urgency === 'CRITICAL') return 'danger';
  if (urgency === 'HIGH') return 'warning';
  if (urgency === 'MEDIUM') return 'info';
  return 'slate';
}

export function priorityLabel(score) {
  const value = Number(score);
  if (!Number.isFinite(value)) return 'Not scored';
  if (value >= 80) return 'Critical';
  if (value >= 65) return 'High';
  if (value >= 45) return 'Medium';
  return 'Low';
}

export function priorityTone(score) {
  const value = Number(score);
  if (!Number.isFinite(value)) return 'slate';
  if (value >= 80) return 'danger';
  if (value >= 65) return 'warning';
  if (value >= 45) return 'info';
  return 'success';
}

export function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function timeAgo(value) {
  if (!value) return '—';
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return '—';
  const minutes = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function initials(nameOrEmail) {
  const text = String(nameOrEmail || 'WarmthOS').replace(/@.*/, '').trim();
  const parts = text.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return 'WO';
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
}

export function shortId(value, length = 10) {
  if (!value) return '—';
  const text = String(value);
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

export function numeric(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function coarseCoordinates(latitude, longitude) {
  const lat = numeric(latitude, NaN);
  const lng = numeric(longitude, NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { latitude: Number(lat.toFixed(2)), longitude: Number(lng.toFixed(2)) };
}
