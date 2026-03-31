import { create } from 'zustand';
import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 120000
});

function normalizeError(error) {
  return error?.response?.data?.error || error?.message || '请求失败';
}

export const useCaseStore = create((set, get) => ({
  cases: [],
  currentCase: null,
  autoRules: null,
  overview: null,
  reportTemplates: [],
  pendingReviewCases: [],
  listFilter: {
    archived: 'exclude',
    status: 'all',
    search: ''
  },
  loading: false,
  error: null,

  clearError: () => set({ error: null }),

  setListFilter: (partial) => {
    set((state) => ({
      listFilter: {
        ...state.listFilter,
        ...partial
      }
    }));
  },

  fetchCases: async (overrideFilter) => {
    set({ loading: true, error: null });

    try {
      const filter = {
        ...get().listFilter,
        ...(overrideFilter || {})
      };

      const params = {};
      if (filter.archived) params.archived = filter.archived;
      if (filter.status && filter.status !== 'all') params.status = filter.status;
      if (filter.search) params.search = filter.search;

      const response = await api.get('/cases', { params });
      set({ cases: response.data, loading: false, listFilter: filter });
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
    }
  },

  fetchOverview: async (window = '7d') => {
    set({ error: null });

    try {
      const response = await api.get('/cases/overview', {
        params: { window }
      });
      const overview = response?.data || null;
      set({ overview });
      return overview;
    } catch (error) {
      set({ error: normalizeError(error) });
      throw error;
    }
  },

  createCase: async (payload) => {
    set({ loading: true, error: null });

    try {
      const response = await api.post('/cases', payload);
      await get().fetchCases();
      set({ loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  fetchCaseDetail: async (caseId) => {
    set({ loading: true, error: null });

    try {
      const response = await api.get(`/cases/${caseId}`);
      set({ currentCase: response.data, loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  fetchReportTemplates: async (options = {}) => {
    const force = Boolean(options?.force);
    const cached = get().reportTemplates;

    if (!force && Array.isArray(cached) && cached.length > 0) {
      return cached;
    }

    set({ error: null });

    try {
      const response = await api.get('/cases/report-templates');
      const templates = Array.isArray(response.data) ? response.data : [];
      set({ reportTemplates: templates });
      return templates;
    } catch (error) {
      set({ error: normalizeError(error) });
      throw error;
    }
  },

  startInvestigation: async (caseId, options = {}) => {
    set({ loading: true, error: null });

    try {
      await api.post(`/cases/${caseId}/investigate`, options);
      await get().fetchCaseDetail(caseId);
      await get().fetchCases();
      await get().fetchPendingReviewCases().catch(() => {});
      set({ loading: false });
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  archiveCase: async (caseId, archived) => {
    set({ loading: true, error: null });

    try {
      await api.patch(`/cases/${caseId}/archive`, { archived });
      await get().fetchCaseDetail(caseId);
      await get().fetchCases();
      set({ loading: false });
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  fetchReport: async (caseId) => {
    set({ error: null });

    try {
      const response = await api.get(`/cases/${caseId}/report`);
      return response.data;
    } catch (error) {
      set({ error: normalizeError(error) });
      throw error;
    }
  },

  fetchReportMarkdown: async (caseId) => {
    set({ error: null });

    try {
      const response = await api.get(`/cases/${caseId}/export/markdown`, {
        responseType: 'text'
      });

      return response.data;
    } catch (error) {
      set({ error: normalizeError(error) });
      throw error;
    }
  },

  fetchReasoningGraph: async (caseId) => {
    set({ error: null });

    try {
      const response = await api.get(`/cases/${caseId}/reasoning-graph`);
      return response.data;
    } catch (error) {
      set({ error: normalizeError(error) });
      throw error;
    }
  },

  manualKeywordSearch: async (payload) => {
    set({ loading: true, error: null });

    try {
      const response = await api.post('/cases/manual/keyword/search', payload);
      set({ loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  manualDescriptionSuggest: async (payload) => {
    set({ loading: true, error: null });

    try {
      const response = await api.post('/cases/manual/description/suggest', payload);
      set({ loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  manualUrlAnalyze: async (payload) => {
    set({ loading: true, error: null });

    try {
      const response = await api.post('/cases/manual/url/analyze', payload);
      set({ loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  fetchAutoRules: async () => {
    set({ error: null });

    try {
      const response = await api.get('/cases/auto/rules');
      set({ autoRules: response.data });
      return response.data;
    } catch (error) {
      set({ error: normalizeError(error) });
      throw error;
    }
  },

  updateAutoRules: async (rulesPatch) => {
    set({ loading: true, error: null });

    try {
      const response = await api.patch('/cases/auto/rules', rulesPatch);
      set({ autoRules: response.data.rules, loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  submitAutoSignal: async (signalPayload) => {
    set({ loading: true, error: null });

    try {
      const response = await api.post('/cases/auto/intake', signalPayload);
      await get().fetchCases();
      set({ loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  discoverHotCases: async (payload) => {
    set({ loading: true, error: null });

    try {
      const response = await api.post('/cases/auto/discover', payload);
      await Promise.allSettled([get().fetchCases(), get().fetchPendingReviewCases()]);
      set({ loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  fetchPendingReviewCases: async () => {
    set({ error: null });

    try {
      const response = await api.get('/cases/pending-review');
      const cases = Array.isArray(response.data) ? response.data : [];
      set({ pendingReviewCases: cases });
      return cases;
    } catch (error) {
      set({ error: normalizeError(error) });
      throw error;
    }
  },

  reviewPendingCase: async (caseId, action) => {
    set({ loading: true, error: null });

    try {
      const response = await api.patch(`/cases/${caseId}/review`, { action });
      await Promise.allSettled([get().fetchCases(), get().fetchPendingReviewCases()]);
      set({ loading: false });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  },

  deleteCase: async (caseId) => {
    set({ loading: true, error: null });

    try {
      const response = await api.delete(`/cases/${caseId}`);
      const currentCase = get().currentCase;
      await Promise.allSettled([get().fetchCases(), get().fetchPendingReviewCases()]);
      set({
        loading: false,
        currentCase: currentCase?.id === caseId ? null : currentCase
      });
      return response.data;
    } catch (error) {
      set({ loading: false, error: normalizeError(error) });
      throw error;
    }
  }
}));

