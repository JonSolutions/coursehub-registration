// In development, requests are forwarded to the backend via the "proxy"
// entry in package.json, so relative paths reach it correctly regardless
// of whether the page itself is being viewed through a host/port the
// browser can otherwise reach directly (e.g. a preview environment that
// only exposes the frontend's own origin). REACT_APP_API_BASE remains
// available as an explicit override for anyone who does need to point at
// a different backend origin.
const API_BASE = process.env.REACT_APP_API_BASE || '';

async function request(path, options) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok || data === null) {
    const message = (data && data.error) || `Request to ${path} failed with ${res.status}`;
    throw new Error(message);
  }
  return data;
}

export function getData() {
  return request('/api/data');
}

export function createCourse(title, credits, costPerCredit) {
  return request('/api/courses', { method: 'POST', body: JSON.stringify({ title, credits, costPerCredit }) });
}

export function deleteCourse(id) {
  return request(`/api/courses/${id}`, { method: 'DELETE' });
}

export function enrollCourse(id) {
  return request(`/api/courses/${id}/enroll`, { method: 'POST' });
}

export function dropEnrollment(id) {
  return request(`/api/enrollments/${id}/drop`, { method: 'POST' });
}
