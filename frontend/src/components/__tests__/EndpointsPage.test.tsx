import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EndpointsPage from '../EndpointsPage';

const getEndpointOptions = vi.fn();
const listEndpoints = vi.fn();
const createEndpoint = vi.fn();

vi.mock('../../lib/endpoints', () => ({
  getEndpointOptions: () => getEndpointOptions(),
  listEndpoints: () => listEndpoints(),
  createEndpoint: (input: unknown) => createEndpoint(input),
  updateEndpoint: vi.fn(),
  rotateEndpointKey: vi.fn(),
  deleteEndpoint: vi.fn(),
  listEndpointSessions: vi.fn(async () => []),
  getTestToken: vi.fn(),
  s2sUrl: () => 'wss://api.example.com/api/v1/s2s',
}));

const provider = (id: string, label: string, configured: boolean) => ({
  id, label, role: 'x', consoleUrl: 'https://example.com', configured, last4: configured ? 'abcd' : null, updatedAt: null,
});

const options = (configured: boolean) => ({
  languages: [{ code: 'en-US', label: 'English', native: 'English', defaultVoiceId: 'v' }, { code: 'hi', label: 'Hindi', native: 'हिन्दी', defaultVoiceId: 'v2' }],
  pipeline: [],
  providerKeys: [provider('deepgram', 'Deepgram', configured), provider('groq', 'Groq', true), provider('cartesia', 'Cartesia', configured)],
  limits: { perEndpoint: 5, perUser: 10, sessionMinutes: 30, endpoints: 20 },
  audio: { input: { encodings: ['linear16'], defaultSampleRate: 16000 }, output: { encoding: 'linear16', sampleRate: 24000 } },
});

const ENDPOINT = {
  id: 'e1', name: 'Order support', instructions: 'Help', greeting: '', language: 'en-US', voiceId: '',
  status: 'active' as const, keyPrefix: 'vk_live_abc123…', usage: { sessions: 3, seconds: 125 },
  lastUsedAt: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z',
};

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BrowserRouter><EndpointsPage /></BrowserRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  getEndpointOptions.mockReset();
  listEndpoints.mockReset();
  createEndpoint.mockReset();
});

describe('EndpointsPage', () => {
  it('says which provider keys are missing', async () => {
    getEndpointOptions.mockResolvedValue(options(false));
    listEndpoints.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/run on your own provider keys/i)).toBeInTheDocument();
    expect(screen.getByText(/Deepgram, Cartesia key/)).toBeInTheDocument();
  });

  it('lists endpoints with their key prefix and usage, and no banner once keys are set', async () => {
    getEndpointOptions.mockResolvedValue(options(true));
    listEndpoints.mockResolvedValue([ENDPOINT]);
    renderPage();
    expect(await screen.findByText('Order support')).toBeInTheDocument();
    expect(screen.getByText('vk_live_abc123…')).toBeInTheDocument();
    expect(screen.getByText(/3 sessions/)).toBeInTheDocument();
    expect(screen.queryByText(/run on your own provider keys/i)).not.toBeInTheDocument();
  });

  it('creates an endpoint and shows its key once', async () => {
    getEndpointOptions.mockResolvedValue(options(true));
    listEndpoints.mockResolvedValue([]);
    createEndpoint.mockResolvedValue({ endpoint: ENDPOINT, key: 'vk_live_' + 'a'.repeat(64) });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'New endpoint' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Order support' } });
    fireEvent.change(screen.getByLabelText('Instructions'), { target: { value: 'Help with orders.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create endpoint' }));
    await waitFor(() => expect(createEndpoint).toHaveBeenCalled());
    expect(createEndpoint.mock.calls[0][0]).toMatchObject({ name: 'Order support', instructions: 'Help with orders.', language: 'en-US' });
    expect(await screen.findByText('vk_live_' + 'a'.repeat(64))).toBeInTheDocument();
    expect(screen.getByText(/can’t be shown again/)).toBeInTheDocument();
  });

  it('says so when loading fails', async () => {
    getEndpointOptions.mockRejectedValue(new Error('Server down'));
    listEndpoints.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/Couldn’t load your endpoints/)).toBeInTheDocument();
    expect(screen.getByText('Server down')).toBeInTheDocument();
  });
});
