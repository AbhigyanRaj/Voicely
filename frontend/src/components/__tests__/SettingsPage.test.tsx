import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import SettingsPage from '../SettingsPage';

const updateProfileName = vi.fn().mockResolvedValue({ _id: 'u1', name: 'New Name', email: 'a@b.com' });

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'u1', name: 'Test User', email: 'a@b.com', subscription: { tier: 'free' } },
    setUser: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('../../lib/auth', () => ({
  updateProfileName: (...args: unknown[]) => updateProfileName(...args),
  setStoredUser: vi.fn(),
}));

vi.mock('../../lib/endpoints', () => ({
  getProviderKeys: vi.fn(async () => [
    { id: 'deepgram', label: 'Deepgram', role: 'Speech to text', consoleUrl: 'https://console.deepgram.com', configured: true, last4: 'wxyz', updatedAt: null },
    { id: 'groq', label: 'Groq', role: 'Language model', consoleUrl: 'https://console.groq.com/keys', configured: false, last4: null, updatedAt: null },
  ]),
  saveProviderKey: vi.fn(),
  removeProviderKey: vi.fn(),
}));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BrowserRouter><SettingsPage /></BrowserRouter>
    </QueryClientProvider>
  );

describe('SettingsPage', () => {
  it('shows the account facts it cannot change', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: /^Settings$/i })).toBeInTheDocument();
    expect(screen.getByText('a@b.com')).toBeInTheDocument();
    // Billing does not exist, so the page says so rather than offering a tab.
    expect(screen.getByText(/no billing yet/i)).toBeInTheDocument();
  });

  it('only enables Save once the name actually changes', () => {
    renderPage();

    const save = screen.getByRole('button', { name: /^Save$/i });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^Name$/i), { target: { value: 'New Name' } });
    expect(save).toBeEnabled();

    fireEvent.click(save);
    expect(updateProfileName).toHaveBeenCalledWith('New Name');
  });

  it('shows provider keys by their last four only, and asks for the missing ones', async () => {
    renderPage();
    expect(await screen.findByText(/ends in wxyz/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Paste your Groq API key/)).toBeInTheDocument();
  });
});
