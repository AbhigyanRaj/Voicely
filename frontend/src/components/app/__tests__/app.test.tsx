import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EndpointsPage from '../EndpointsPage';
import EndpointDetailPage from '../EndpointDetailPage';
import KeysPage from '../KeysPage';
import SettingsPage from '../SettingsPage';

const api = {
  getEndpointOptions: vi.fn(),
  listEndpoints: vi.fn(),
  getEndpoint: vi.fn(),
  getProviderKeys: vi.fn(),
  updateProfileName: vi.fn(),
};

vi.mock('../../../lib/endpoints', () => ({
  getEndpointOptions: () => api.getEndpointOptions(),
  listEndpoints: () => api.listEndpoints(),
  getEndpoint: (id: string) => api.getEndpoint(id),
  getProviderKeys: () => api.getProviderKeys(),
  listEndpointSessions: vi.fn(async () => []),
  listAllSessions: vi.fn(async () => []),
  createEndpoint: vi.fn(),
  updateEndpoint: vi.fn(),
  rotateEndpointKey: vi.fn(),
  deleteEndpoint: vi.fn(),
  saveProviderKey: vi.fn(),
  removeProviderKey: vi.fn(),
  getTestToken: vi.fn(),
  s2sUrl: () => 'wss://api.example.com/api/v1/s2s',
}));
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { _id: 'u1', name: 'Dev', email: 'dev@example.com' }, setUser: vi.fn(), signOut: vi.fn(async () => {}) }),
}));
vi.mock('../../../lib/auth', () => ({
  updateProfileName: (name: string) => api.updateProfileName(name),
  setStoredUser: vi.fn(),
}));

const key = (id: string, label: string, configured: boolean) => ({
  id, label, role: 'role', consoleUrl: 'https://console.example.com', configured, last4: configured ? 'wxyz' : null, updatedAt: null,
});
const options = (configured: boolean) => ({
  languages: [{ code: 'en-US', label: 'English', native: 'English', defaultVoiceId: 'v' }],
  pipeline: [],
  providerKeys: [key('deepgram', 'Deepgram', configured), key('groq', 'Groq', true), key('cartesia', 'Cartesia', configured)],
  limits: { perEndpoint: 5, perUser: 10, sessionMinutes: 30, endpoints: 20 },
  audio: { input: { encodings: ['linear16'], defaultSampleRate: 16000 }, output: { encoding: 'linear16', sampleRate: 24000 } },
});
const ENDPOINT = {
  id: 'e1', name: 'Order support', instructions: 'Help with orders.', greeting: '', language: 'en-US', voiceId: '',
  status: 'active' as const, keyPrefix: 'vk_live_abc123…', usage: { sessions: 3, seconds: 125 },
  lastUsedAt: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z',
};

const renderAt = (path: string, element: React.ReactNode, routePath = path, state?: unknown) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes><Route path={routePath} element={element} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>
);

beforeEach(() => Object.values(api).forEach(fn => fn.mockReset()));

describe('Endpoints', () => {
  it('walks a new account through keys, endpoint and connect', async () => {
    api.getEndpointOptions.mockResolvedValue(options(false));
    api.listEndpoints.mockResolvedValue([]);
    renderAt('/endpoints', <EndpointsPage />);
    expect(await screen.findByText('Add your provider keys')).toBeInTheDocument();
    expect(screen.getByText('Still needed: Deepgram, Cartesia.')).toBeInTheDocument();
    expect(screen.getByText('No endpoints yet')).toBeInTheDocument();
  });

  it('lists endpoints with their key prefix and usage', async () => {
    api.getEndpointOptions.mockResolvedValue(options(true));
    api.listEndpoints.mockResolvedValue([{ ...ENDPOINT, usage: { sessions: 3, seconds: 125 } }]);
    renderAt('/endpoints', <EndpointsPage />);
    expect(await screen.findByText('Order support')).toBeInTheDocument();
    expect(screen.getByText('vk_live_abc123…')).toBeInTheDocument();
    expect(screen.getByText('2 min')).toBeInTheDocument();
    // Keys set and the endpoint has been used: no onboarding steps.
    expect(screen.queryByText('Add your provider keys')).not.toBeInTheDocument();
  });

  it('says so when loading fails', async () => {
    api.getEndpointOptions.mockRejectedValue(new Error('Server down'));
    api.listEndpoints.mockResolvedValue([]);
    renderAt('/endpoints', <EndpointsPage />);
    expect(await screen.findByText('Server down')).toBeInTheDocument();
  });
});

describe('Endpoint detail', () => {
  it('shows a new key once, then the connect details and the tabs', async () => {
    api.getEndpointOptions.mockResolvedValue(options(true));
    api.getEndpoint.mockResolvedValue(ENDPOINT);
    const fresh = 'vk_live_' + 'a'.repeat(64);
    renderAt('/endpoints/e1', <EndpointDetailPage />, '/endpoints/:id', { newKey: fresh });
    expect(await screen.findByText(fresh)).toBeInTheDocument();
    expect(screen.getByText('Copy your key now')).toBeInTheDocument();
    expect(screen.getAllByText('wss://api.example.com/api/v1/s2s').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText(fresh)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Configure' }));
    expect(screen.getByLabelText('Instructions')).toHaveValue('Help with orders.');
  });

  it('warns when provider keys are missing and keeps the test button off', async () => {
    api.getEndpointOptions.mockResolvedValue(options(false));
    api.getEndpoint.mockResolvedValue(ENDPOINT);
    renderAt('/endpoints/e1', <EndpointDetailPage />, '/endpoints/:id');
    expect(await screen.findByText(/Sessions are refused until/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Test' }));
    expect(screen.getByRole('button', { name: /Talk to it/ })).toBeDisabled();
  });

  it('asks before making a new key', async () => {
    api.getEndpointOptions.mockResolvedValue(options(true));
    api.getEndpoint.mockResolvedValue(ENDPOINT);
    renderAt('/endpoints/e1', <EndpointDetailPage />, '/endpoints/:id');
    fireEvent.click(await screen.findByRole('button', { name: 'New key' }));
    expect(screen.getByText('The current key stops working at once.')).toBeInTheDocument();
  });
});

describe('Provider keys', () => {
  it('shows saved keys by their last four and asks for the rest', async () => {
    api.getProviderKeys.mockResolvedValue([key('deepgram', 'Deepgram', true), key('groq', 'Groq', false), key('cartesia', 'Cartesia', true)]);
    renderAt('/keys', <KeysPage />);
    expect(await screen.findAllByText(/ends in wxyz/)).toHaveLength(2);
    expect(screen.getByPlaceholderText('Paste your Groq API key')).toBeInTheDocument();
  });
});

describe('Settings', () => {
  it('saves the name only once it changes', async () => {
    api.updateProfileName.mockResolvedValue({ _id: 'u1', name: 'New', email: 'dev@example.com' });
    renderAt('/settings', <SettingsPage />);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New' } });
    fireEvent.click(save);
    await waitFor(() => expect(api.updateProfileName).toHaveBeenCalledWith('New'));
    expect(screen.getByText('dev@example.com')).toBeInTheDocument();
  });
});
