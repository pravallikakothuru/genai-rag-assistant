/**
 * Centralized API client with interceptors, error handling, and auth.
 */
import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from "axios";
import Cookies from "js-cookie";
import { Token } from "@/types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const API_V1 = `${API_BASE_URL}/api/v1`;

// Token storage keys
const ACCESS_TOKEN_KEY = "access_token";
const REFRESH_TOKEN_KEY = "refresh_token";

// Create axios instance
const apiClient: AxiosInstance = axios.create({
  baseURL: API_V1,
  timeout: 60000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor: add auth token
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = Cookies.get(ACCESS_TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle 401 with refresh
let isRefreshing = false;
let failedQueue: Array<{ resolve: Function; reject: Function }> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = Cookies.get(REFRESH_TOKEN_KEY);
      if (!refreshToken) {
        clearTokens();
        window.location.href = "/login";
        return Promise.reject(error);
      }

      try {
        const response = await axios.post<Token>(`${API_V1}/auth/refresh`, {
          refresh_token: refreshToken,
        });
        const { access_token, refresh_token } = response.data;
        setTokens(access_token, refresh_token);
        processQueue(null, access_token);
        originalRequest.headers.Authorization = `Bearer ${access_token}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearTokens();
        window.location.href = "/login";
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

// Token helpers
export const setTokens = (accessToken: string, refreshToken: string) => {
  Cookies.set(ACCESS_TOKEN_KEY, accessToken, { expires: 1, sameSite: "strict" });
  Cookies.set(REFRESH_TOKEN_KEY, refreshToken, { expires: 7, sameSite: "strict" });
};

export const clearTokens = () => {
  Cookies.remove(ACCESS_TOKEN_KEY);
  Cookies.remove(REFRESH_TOKEN_KEY);
};

export const getAccessToken = () => Cookies.get(ACCESS_TOKEN_KEY);

// ============================================================
// Auth API
// ============================================================
export const authAPI = {
  register: (data: { email: string; username: string; password: string; full_name?: string }) =>
    apiClient.post("/auth/register", data),

  login: (email: string, password: string) =>
    apiClient.post<Token>("/auth/login", { email, password }),

  refreshToken: (refreshToken: string) =>
    apiClient.post<Token>("/auth/refresh", { refresh_token: refreshToken }),

  getMe: () => apiClient.get("/auth/me"),

  updateProfile: (data: { full_name?: string; email?: string }) =>
    apiClient.put("/auth/me", data),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiClient.post("/auth/change-password", {
      current_password: currentPassword,
      new_password: newPassword,
    }),
};

// ============================================================
// Documents API
// ============================================================
export const documentsAPI = {
  upload: (file: File, onProgress?: (progress: number) => void) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiClient.post("/documents/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });
  },

  list: (page = 1, pageSize = 20, status?: string) =>
    apiClient.get("/documents/", { params: { page, page_size: pageSize, status } }),

  get: (id: number) => apiClient.get(`/documents/${id}`),

  delete: (id: number) => apiClient.delete(`/documents/${id}`),

  reindex: (id: number) => apiClient.post(`/documents/${id}/reindex`),

  getChunks: (id: number) => apiClient.get(`/documents/${id}/chunks`),

  getStats: () => apiClient.get("/documents/stats/overview"),
};

// ============================================================
// Chat API
// ============================================================
export const chatAPI = {
  createConversation: (title?: string) =>
    apiClient.post("/chat/conversations", { title }),

  listConversations: (page = 1, pageSize = 20) =>
    apiClient.get("/chat/conversations", { params: { page, page_size: pageSize } }),

  getConversation: (id: number) => apiClient.get(`/chat/conversations/${id}`),

  deleteConversation: (id: number) => apiClient.delete(`/chat/conversations/${id}`),

  sendMessage: (data: {
    message: string;
    conversation_id?: number;
    stream?: boolean;
    use_rag?: boolean;
    top_k?: number;
    temperature?: number;
  }) => apiClient.post("/chat/send", { ...data, stream: false }),

  sendMessageStream: async function* (data: {
    message: string;
    conversation_id?: number;
    use_rag?: boolean;
    top_k?: number;
    temperature?: number;
  }) {
    const token = getAccessToken();
    const response = await fetch(`${API_V1}/chat/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ...data, stream: true }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const reader = response.body?.getReader();
    const decoder = new TextDecoder();

    if (!reader) return;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const text = decoder.decode(value);
      const lines = text.split("\n");

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const data = line.slice(6);
          if (data.trim()) {
            try {
              yield JSON.parse(data);
            } catch (e) {
              // Skip malformed JSON
            }
          }
        }
      }
    }
  },
};

// ============================================================
// Admin API
// ============================================================
export const adminAPI = {
  listUsers: (page = 1, pageSize = 50) =>
    apiClient.get("/admin/users", { params: { page, page_size: pageSize } }),

  getUser: (id: number) => apiClient.get(`/admin/users/${id}`),

  toggleUserActive: (id: number) => apiClient.put(`/admin/users/${id}/toggle-active`),

  listAllDocuments: (page = 1, pageSize = 50) =>
    apiClient.get("/admin/documents", { params: { page, page_size: pageSize } }),

  getSystemStats: () => apiClient.get("/admin/system/stats"),

  deleteDocument: (id: number) => apiClient.delete(`/admin/documents/${id}`),
};

// ============================================================
// Health API
// ============================================================
export const healthAPI = {
  check: () => apiClient.get("/health/"),
  detailed: () => apiClient.get("/health/detailed"),
};

export default apiClient;
