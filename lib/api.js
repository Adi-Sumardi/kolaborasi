// API Helper functions
const API_URL = '/api';

// Get token from localStorage
export const getToken = () => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('token');
  }
  return null;
};

// Set token to localStorage
export const setToken = (token) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem('token', token);
  }
};

// Notify Electron main process about auth changes
export const notifyElectronAuth = (token, user) => {
  if (typeof window !== 'undefined' && window.electronAPI?.isElectron && token && user?.id) {
    window.electronAPI.notifyLogin(token, user);
  }
};

// Remove token from localStorage
export const removeToken = () => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('token');
    // Notify Electron to stop agent on logout
    if (window.electronAPI?.isElectron) {
      window.electronAPI.notifyLogout();
    }
  }
};

// Get user from localStorage
export const getUser = () => {
  if (typeof window !== 'undefined') {
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
  }
  return null;
};

// Set user to localStorage
export const setUser = (user) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem('user', JSON.stringify(user));
  }
};

// Remove user from localStorage
export const removeUser = () => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('user');
  }
};

// API request helper
const apiRequest = async (endpoint, options = {}) => {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}/${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json();

  if (!response.ok) {
    // Handle 401 Unauthorized - auto logout and redirect.
    // Kecuali saat login: 401 di sana berarti password/kode 2FA salah — dulu
    // halaman langsung dimuat ulang sehingga pesan salahnya tidak pernah terlihat.
    if (response.status === 401 && !endpoint.startsWith('auth/login')) {
      removeToken();
      removeUser();
      if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
    }
    // Sertakan rincian validasi (mis. syarat password) agar pesan error jelas
    const details = Array.isArray(data.details) && data.details.length ? `: ${data.details.join(', ')}` : '';
    throw new Error((data.error || 'Terjadi kesalahan') + details);
  }

  return data;
};

// Auth API
export const authAPI = {
  login: (credentials) => apiRequest('auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  }),
  
  getMe: () => apiRequest('auth/me'),
  
  get2FAQRCode: () => apiRequest('auth/2fa/qrcode'),
  
  enable2FA: (code) => apiRequest('auth/2fa/enable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  }),
};

// Division API
export const divisionAPI = {
  getAll: () => apiRequest('divisions'),
  
  create: (data) => apiRequest('divisions', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  update: (id, data) => apiRequest(`divisions/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  
  delete: (id) => apiRequest(`divisions/${id}`, {
    method: 'DELETE',
  }),
};

// Jobdesk API
export const jobdeskAPI = {
  getAll: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`jobdesks${qs ? `?${qs}` : ''}`);
  },

  getById: (id) => apiRequest(`jobdesks/${id}`),

  create: (data) => apiRequest('jobdesks', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  bulkCreate: (jobdesks) => apiRequest('jobdesks/bulk-create', {
    method: 'POST',
    body: JSON.stringify({ jobdesks }),
  }),

  update: (id, data) => apiRequest(`jobdesks/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  delete: (id) => apiRequest(`jobdesks/${id}`, {
    method: 'DELETE',
  }),

  updateStatus: (id, status) => apiRequest(`jobdesks/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  }),

  updateAdjustment: (id, data) => apiRequest(`jobdesks/${id}/adjustment`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  // Submissions
  getSubmissions: (jobdeskId) => apiRequest(`jobdesks/${jobdeskId}/submissions`),

  createSubmission: (jobdeskId, data) => apiRequest(`jobdesks/${jobdeskId}/submissions`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  uploadSubmissionFile: async (jobdeskId, formData) => {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/jobdesks/${jobdeskId}/submissions/upload`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
      body: formData,
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || 'Upload failed');
    }
    return res.json();
  },

  deleteSubmission: (submissionId) => apiRequest(`jobdesk-submissions/${submissionId}`, {
    method: 'DELETE',
  }),

  // Comments
  getComments: (jobdeskId) => apiRequest(`jobdesks/${jobdeskId}/comments`),

  createComment: (jobdeskId, comment, taskType) => apiRequest(`jobdesks/${jobdeskId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ comment, taskType: taskType || null }),
  }),

  updateComment: (jobdeskId, commentId, comment) => apiRequest(`jobdesks/${jobdeskId}/comments/${commentId}`, {
    method: 'PUT',
    body: JSON.stringify({ comment }),
  }),

  deleteComment: (jobdeskId, commentId) => apiRequest(`jobdesks/${jobdeskId}/comments/${commentId}`, {
    method: 'DELETE',
  }),
};

// Daily Log API
export const dailyLogAPI = {
  getAll: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`daily-logs${queryString ? `?${queryString}` : ''}`);
  },
  
  create: (data) => apiRequest('daily-logs', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

// KPI API
export const kpiAPI = {
  get: (queryParams) => {
    const queryString = new URLSearchParams(queryParams).toString();
    return apiRequest(`kpi${queryString ? `?${queryString}` : ''}`);
  },
  getData: (queryParams) => {
    const queryString = new URLSearchParams(queryParams).toString();
    return apiRequest(`kpi${queryString ? `?${queryString}` : ''}`);
  },
};

export const rekapAPI = {
  getKaryawan: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`rekap/karyawan${queryString ? `?${queryString}` : ''}`);
  },
  getKaryawanDetail: (userId, params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`rekap/karyawan/${userId}${queryString ? `?${queryString}` : ''}`);
  },
};

export const profileAPI = {
  getProfile: (userId) => apiRequest(`profile/${userId}`),
  
  getAttachments: (userId, params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`profile/${userId}/attachments${queryString ? `?${queryString}` : ''}`);
  },
  
  uploadPhoto: async (file) => {
    const token = getToken();
    const formData = new FormData();
    formData.append('photo', file);
    
    const response = await fetch(`${API_URL}/profile/photo`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      },
      body: formData
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Failed to upload photo');
    }
    
    return data;
  }
};

// User API
export const userAPI = {
  getAll: () => apiRequest('users'),
  getList: () => apiRequest('users/list'),

  // Hanya admin yang boleh membuat akun (endpoint publik auth/register sudah dihapus)
  create: (data) => apiRequest('users', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  update: (id, data) => apiRequest(`users/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  
  updateStatus: (id, isActive) => apiRequest(`users/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ isActive }),
  }),
  
  updateDivision: (id, divisionId) => apiRequest(`users/${id}/division`, {
    method: 'PUT',
    body: JSON.stringify({ divisionId }),
  }),
  
  changePassword: (id, newPassword) => apiRequest(`users/${id}/password`, {
    method: 'PUT',
    body: JSON.stringify({ newPassword }),
  }),

  changeOwnPassword: (id, currentPassword, newPassword) => apiRequest(`users/${id}/password`, {
    method: 'PUT',
    body: JSON.stringify({ currentPassword, newPassword }),
  }),

  updateOwnEmail: (id, currentPassword, newEmail) => apiRequest(`users/${id}/email`, {
    method: 'PUT',
    body: JSON.stringify({ currentPassword, newEmail }),
  }),

  updateOwnProfile: (id, name) => apiRequest(`users/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name }),
  }),
  
  delete: (id) => apiRequest(`users/${id}`, {
    method: 'DELETE',
  }),
};

// Todo API
export const todoAPI = {
  getAll: () => apiRequest('todos'),
  
  create: (data) => apiRequest('todos', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  update: (id, data) => apiRequest(`todos/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  
  delete: (id) => apiRequest(`todos/${id}`, {
    method: 'DELETE',
  }),
  
  convertToLog: (id, hoursSpent) => apiRequest(`todos/${id}/convert-to-log`, {
    method: 'POST',
    body: JSON.stringify({ hoursSpent }),
  }),
};

// Chat API
export const chatAPI = {
  getRooms: () => apiRequest('chat/rooms'),
  
  createRoom: (data) => apiRequest('chat/rooms', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  updateRoom: (roomId, data) => apiRequest(`chat/rooms/${roomId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  
  getMessages: (roomId, limit = 50) => apiRequest(`chat/rooms/${roomId}/messages?limit=${limit}`),
  
  sendMessage: (data) => apiRequest('chat/messages', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

// Notification API
export const notificationAPI = {
  getAll: () => apiRequest('notifications'),
  
  markAsRead: (id) => apiRequest(`notifications/${id}/read`, {
    method: 'PUT',
  }),
};

// Attachment API
export const attachmentAPI = {
  getAll: (jobdeskId) => apiRequest(`jobdesks/${jobdeskId}/attachments`),
  
  createLink: (jobdeskId, data) => apiRequest(`jobdesks/${jobdeskId}/attachments`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  createFile: async (jobdeskId, file) => {
    const token = getToken();
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', 'file');
    
    const response = await fetch(`/api/jobdesks/${jobdeskId}/attachments/upload`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
      body: formData,
    });
    
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Upload failed');
    }
    return data;
  },
  
  delete: (id) => apiRequest(`attachments/${id}`, {
    method: 'DELETE',
  }),
};

// Client API (Tax Consulting)
export const clientAPI = {
  getAll: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`clients${queryString ? `?${queryString}` : ''}`);
  },

  getById: (id) => apiRequest(`clients/${id}`),

  create: (data) => apiRequest('clients', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  update: (id, data) => apiRequest(`clients/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  delete: (id) => apiRequest(`clients/${id}`, {
    method: 'DELETE',
  }),

  assignEmployee: (clientId, userId, isPrimary = false) => apiRequest(`clients/${clientId}/assign`, {
    method: 'POST',
    body: JSON.stringify({ userId, isPrimary }),
  }),

  updateAssignment: (clientId, userId, isPrimary) => apiRequest(`clients/${clientId}/assign/${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ isPrimary }),
  }),

  unassignEmployee: (clientId, userId) => apiRequest(`clients/${clientId}/assign/${userId}`, {
    method: 'DELETE',
  }),

  // Ringkasan pekerjaan/SP2DK per klien & kalender kewajiban (lib/clients.js)
  overview: () => apiRequest('clients/overview'),
  obligations: (id, year) => apiRequest(`clients/${id}/obligations?year=${year}`),
};

// Tax Period API (Tax Consulting)
export const taxPeriodAPI = {
  getAll: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`tax-periods${queryString ? `?${queryString}` : ''}`);
  },

  getById: (id) => apiRequest(`tax-periods/${id}`),

  getStats: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`tax-periods/stats${queryString ? `?${queryString}` : ''}`);
  },

  create: (data) => apiRequest('tax-periods', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  generateBulk: (data) => apiRequest('tax-periods/generate', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  update: (id, data) => apiRequest(`tax-periods/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  updateStatus: (id, field, status) => apiRequest(`tax-periods/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ field, status }),
  }),

  delete: (id) => apiRequest(`tax-periods/${id}`, {
    method: 'DELETE',
  }),
};

// Warning Letters API (Tax Consulting)
export const warningLetterAPI = {
  getAll: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`warning-letters${queryString ? `?${queryString}` : ''}`);
  },

  create: (data) => apiRequest('warning-letters', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  update: (id, data) => apiRequest(`warning-letters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  delete: (id) => apiRequest(`warning-letters/${id}`, {
    method: 'DELETE',
  }),
};

// SP2DK Notices API (Tax Consulting)
export const sp2dkAPI = {
  getAll: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`sp2dk${queryString ? `?${queryString}` : ''}`);
  },

  create: (data) => apiRequest('sp2dk', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  update: (id, data) => apiRequest(`sp2dk/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  confirm: (id, data) => apiRequest(`sp2dk/${id}/confirm`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  delete: (id) => apiRequest(`sp2dk/${id}`, {
    method: 'DELETE',
  }),
};

// KPI V2 API (Enhanced Tax KPI)
export const kpiV2API = {
  getData: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`kpi-v2${queryString ? `?${queryString}` : ''}`);
  },

  getSummary: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`kpi-v2/summary${queryString ? `?${queryString}` : ''}`);
  },
};

// Monitor API (Screen Monitoring)
export const monitorAPI = {
  getSessions: () => apiRequest('monitor/sessions'),
  connect: (monitorCode) => apiRequest('monitor/connect', {
    method: 'POST',
    body: JSON.stringify({ monitorCode }),
  }),
};

// Billing API
export const billingAPI = {
  getAll: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`billing${queryString ? `?${queryString}` : ''}`);
  },
  create: (data) => apiRequest('billing', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id, data) => apiRequest(`billing/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id) => apiRequest(`billing/${id}`, { method: 'DELETE' }),
  bulkCreate: (periodMonth, periodYear) => apiRequest('billing/bulk', {
    method: 'POST',
    body: JSON.stringify({ periodMonth, periodYear }),
  }),
  uploadFile: (id, formData) => apiRequest(`billing/${id}/upload`, {
    method: 'POST',
    body: formData,
    headers: {}, // biarkan browser set Content-Type multipart boundary
  }),
};

// Beranda per peran (lib/dashboard.js)
export const dashboardAPI = {
  get: () => apiRequest('dashboard'),
};

// Aktivitas PC dari Desktop Agent (lib/activity.js)
export const activityAPI = {
  day: (userId, date) => apiRequest(`activity/day?${new URLSearchParams({ userId, date })}`),
  team: (range, date) => apiRequest(`activity/team?${new URLSearchParams({ range, date })}`),
  getSettings: () => apiRequest('activity/settings'),
  saveSettings: (settings) => apiRequest('activity/settings', { method: 'PUT', body: JSON.stringify(settings) }),
};

// Daftar pekerjaan dengan tenggat terhitung (lib/work.js)
export const workAPI = {
  list: (params = {}) => {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== ''));
    const queryString = new URLSearchParams(clean).toString();
    return apiRequest(`work${queryString ? `?${queryString}` : ''}`);
  },
};

// Staff Output Monitoring API
export const monitoringAPI = {
  getStaffOutput: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`monitoring/staff-output${queryString ? `?${queryString}` : ''}`);
  },
};

// Work Session API (Jam Kerja)
export const workSessionAPI = {
  clockIn: (data = {}) => apiRequest('work-sessions/clock-in', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  clockOut: () => apiRequest('work-sessions/clock-out', {
    method: 'PUT',
  }),
  getSessions: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`work-sessions${queryString ? `?${queryString}` : ''}`);
  },
  getSummary: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`work-sessions/summary${queryString ? `?${queryString}` : ''}`);
  },
  // Grid mingguan per orang per hari (start = Senin, YYYY-MM-DD)
  getWeek: (start) => apiRequest(`work-sessions/week?start=${start}`),
};
