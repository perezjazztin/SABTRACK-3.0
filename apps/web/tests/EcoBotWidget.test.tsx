import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { EcoBotWidget } from '@/components/EcoBotWidget';
import * as apiClient from '@/lib/api-client';
import * as authContext from '@/lib/auth-context';

describe('EcoBotWidget Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Mock scrollIntoView in JSDOM
    window.HTMLElement.prototype.scrollIntoView = vi.fn();

    // Mock auth
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'user-1',
        email: 'resident@sabtrack.local',
        full_name: 'Faith Valencia',
        role: 'RESIDENT',
        is_active: true,
        area_id: 2,
      },
      isAuthenticated: true,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      hasRole: vi.fn(),
      hasPermission: vi.fn(),
      refreshSession: vi.fn(),
    });

    // Mock API client prompts
    vi.spyOn(apiClient, 'getEcoBotPrompts').mockResolvedValue([
      {
        id: 'p1',
        category: 'UPCYCLING',
        prompt: 'Paano gawing pataba ang balat ng gulay at prutas?',
        icon: 'Sprout',
      },
      {
        id: 'p2',
        category: 'UPCYCLING',
        prompt: 'Self-watering planter mula sa plastic bottles',
        icon: 'Recycle',
      },
    ]);
  });

  it('opens admin analytics with dashboard filters and separates conversations', async () => {
    const auth = authContext.useAuth();
    vi.mocked(authContext.useAuth).mockReturnValue({
      ...auth, user: { ...auth.user!, role: 'BARANGAY_ADMIN' },
    });
    const ask = vi.spyOn(apiClient, 'askAnalytics').mockResolvedValue({
      reply: 'Sample computed response', topic: 'trend', filters: { days: 7, area_id: 3 },
    });
    render(<EcoBotWidget />);
    const detail = { days: 14, dataset_mode: 'production', area_id: 3 };
    fireEvent(window, new CustomEvent('ecobot:ask', { detail }));
    fireEvent.click(screen.getByText('Compare reporting trends'));
    expect(await screen.findByText('Sample computed response')).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith('Compare reporting trends', detail, undefined);
    fireEvent.click(screen.getByText('General'));
    expect(screen.queryByText('Sample computed response')).toBeNull();
    fireEvent.click(screen.getByText('Analytics'));
    expect(screen.getByText('Sample computed response')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Ask about your analytics...');
    fireEvent.change(input, { target: { value: 'What about yesterday?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(ask).toHaveBeenLastCalledWith('What about yesterday?', { days: 7, area_id: 3 }, 'trend');
    await waitFor(() => expect(input).toBeEnabled());
  });

  it('renders closed floating button by default with EcoBot label', () => {
    render(<EcoBotWidget />);
    const trigger = screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i });
    expect(trigger).toBeInTheDocument();
    expect(screen.getByText('EcoBot')).toBeInTheDocument();
    expect(screen.queryByText(/Waste & Upcycling AI/i)).not.toBeInTheDocument();
  });

  it('clicking trigger opens chat drawer and displays welcome message', async () => {
    render(<EcoBotWidget />);
    const trigger = screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i });
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog', { name: /EcoBot Chat Window/i })).toBeInTheDocument();
    expect(screen.getByText(/Mabuhay! Ako si/i)).toBeInTheDocument();
    expect(screen.queryByText('Analytics')).toBeNull();
    expect(screen.getByPlaceholderText(/Tanungin si EcoBot/i)).toBeInTheDocument();
  });

  it('sends inquiry and renders bot response with upcycling project and citations', async () => {
    vi.spyOn(apiClient, 'queryEcoBot').mockResolvedValue({
      reply: 'Maaari mong gamitin ang mga bote ng softdrinks bilang self-watering vertical pots!',
      is_from_cache: false,
      is_fallback: false,
      model_used: 'gemini-1.5-flash-search',
      citations: [
        {
          title: 'DIY Plastic Bottle Planters Guide',
          url: 'https://example.com/diy-planter',
        },
      ],
      featured_project: {
        id: 'plastic-planter',
        title: 'Self-Watering Plastic Bottle Planter',
        category: 'PLASTIC_RECYCLING',
        materials_needed: ['1.5L bottle', 'cotton string', 'soil'],
        difficulty: 'Easy',
        estimated_time: '15 mins',
        benefits: 'Reduces plastic waste',
        steps: [
          {
            step_number: 1,
            title: 'Cut Bottle',
            instruction: 'Cut horizontally.',
          },
        ],
      },
      suggested_prompts: ['Next upcycling project'],
    });

    render(<EcoBotWidget />);
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    const input = screen.getByPlaceholderText(/Tanungin si EcoBot/i);
    fireEvent.change(input, { target: { value: 'Paano i-recycle ang bote?' } });

    const sendBtn = screen.getByRole('button', { name: /Send message to EcoBot/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByText(/Maaari mong gamitin ang mga bote ng softdrinks/i)).toBeInTheDocument();
    });

    // Check featured project rendering
    expect(screen.getByText('Self-Watering Plastic Bottle Planter')).toBeInTheDocument();
    expect(screen.getByText(/DIY Upcycling Blueprint/i)).toBeInTheDocument();

    // Check web citation
    expect(screen.getByText('DIY Plastic Bottle Planters Guide')).toBeInTheDocument();
  });

  it('displays "EcoBot is typing..." in English while waiting for a response', async () => {
    let resolveQuery: (value: unknown) => void = () => {};
    const queryPromise = new Promise((resolve) => {
      resolveQuery = resolve;
    });
    vi.spyOn(apiClient, 'queryEcoBot').mockReturnValue(queryPromise as never);

    render(<EcoBotWidget />);
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    const input = screen.getByPlaceholderText(/Tanungin si EcoBot/i);
    fireEvent.change(input, { target: { value: 'Test query' } });
    fireEvent.click(screen.getByRole('button', { name: /Send message to EcoBot/i }));

    expect(screen.getByText('EcoBot is typing...')).toBeInTheDocument();

    resolveQuery({
      reply: 'Test response',
      is_from_cache: false,
      is_fallback: false,
      model_used: 'test',
    });

    await waitFor(() => {
      expect(screen.queryByText('EcoBot is typing...')).not.toBeInTheDocument();
      expect(screen.getByText('Test response')).toBeInTheDocument();
    });
  });

  it('can minimize and close the chat drawer', () => {
    render(<EcoBotWidget />);
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    const minimizeBtn = screen.getByRole('button', { name: /Minimize/i });
    fireEvent.click(minimizeBtn);
    expect(screen.getByRole('button', { name: /Expand/i })).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /Close chat/i });
    fireEvent.click(closeBtn);

    // Chat dialog should be closed and floating trigger button reappears
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i })).toBeInTheDocument();
  });

  it('automatically closes when the user clicks anywhere outside the chatbot window', () => {
    render(
      <div>
        <div data-testid="outside-area">Outside Content</div>
        <EcoBotWidget />
      </div>
    );

    // Open chat drawer
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));
    expect(screen.getByRole('dialog', { name: /EcoBot Chat Window/i })).toBeInTheDocument();

    // Click outside
    const outsideElement = screen.getByTestId('outside-area');
    fireEvent.mouseDown(outsideElement);

    // Chat drawer should be closed and trigger button should be visible again
    expect(screen.queryByRole('dialog', { name: /EcoBot Chat Window/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i })).toBeInTheDocument();
  });

  it('does not close when clicking inside the chatbot window', () => {
    render(<EcoBotWidget />);

    // Open chat drawer
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));
    const dialog = screen.getByRole('dialog', { name: /EcoBot Chat Window/i });
    expect(dialog).toBeInTheDocument();

    // Click inside the dialog on input or header
    const input = screen.getByPlaceholderText(/Tanungin si EcoBot/i);
    fireEvent.mouseDown(input);
    expect(screen.getByRole('dialog', { name: /EcoBot Chat Window/i })).toBeInTheDocument();

    // Click inside the dialog header
    const headerTitle = screen.getByText('Barangay Sabang Civic Assistant');
    fireEvent.mouseDown(headerTitle);
    expect(screen.getByRole('dialog', { name: /EcoBot Chat Window/i })).toBeInTheDocument();
  });

  it('allows user to easily reopen the chatbot using the chatbot icon after clicking outside', () => {
    render(<EcoBotWidget />);

    // Open chat drawer
    const openTrigger = screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i });
    fireEvent.click(openTrigger);
    expect(screen.getByRole('dialog', { name: /EcoBot Chat Window/i })).toBeInTheDocument();

    // Click outside to dismiss
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: /EcoBot Chat Window/i })).not.toBeInTheDocument();

    // Reopen using the trigger button
    const reopenTrigger = screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i });
    expect(reopenTrigger).toBeInTheDocument();
    fireEvent.click(reopenTrigger);

    // Dialog should be open again
    expect(screen.getByRole('dialog', { name: /EcoBot Chat Window/i })).toBeInTheDocument();
  });

  it('closes when clicking outside even while minimized', () => {
    render(<EcoBotWidget />);

    // Open chat drawer
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    // Minimize
    fireEvent.click(screen.getByRole('button', { name: /Minimize/i }));
    expect(screen.getByRole('button', { name: /Expand/i })).toBeInTheDocument();

    // Click outside
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: /EcoBot Chat Window/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i })).toBeInTheDocument();
  });

  it('is movable via dragging and repositions on screen', () => {
    render(<EcoBotWidget />);
    const trigger = screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i });
    const container = screen.getByTestId('ecobot-container');

    // Default position uses bottom-5 right-5
    expect(container).toHaveClass('bottom-5', 'right-5');

    // Start drag
    fireEvent.mouseDown(trigger, { clientX: 500, clientY: 500, button: 0 });

    // Move pointer by 50px
    fireEvent(window, new MouseEvent('mousemove', { clientX: 550, clientY: 560 }));
    fireEvent(window, new MouseEvent('mouseup'));

    // Container should now have custom left and top styling
    expect(container.style.left).toBeDefined();
    expect(container.style.top).toBeDefined();

    // Double clicking resets to default position
    fireEvent.doubleClick(trigger);
    expect(container).toHaveClass('bottom-5', 'right-5');
  });

  it('allows dragging open chat window by header bar', () => {
    render(<EcoBotWidget />);
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    const container = screen.getByTestId('ecobot-container');
    const headerTitle = screen.getByText('Barangay Sabang Civic Assistant');

    // Drag from header
    fireEvent.mouseDown(headerTitle, { clientX: 400, clientY: 400, button: 0 });
    fireEvent(window, new MouseEvent('mousemove', { clientX: 300, clientY: 250 }));
    fireEvent(window, new MouseEvent('mouseup'));

    expect(container.style.left).toBeDefined();
    expect(container.style.top).toBeDefined();

    // Reset via double-click on header
    fireEvent.doubleClick(headerTitle);
    expect(container).toHaveClass('bottom-5', 'right-5');
  });

  it('resets to default position when user clicks close after moving the widget', () => {
    render(<EcoBotWidget />);
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    const container = screen.getByTestId('ecobot-container');
    const headerTitle = screen.getByText('Barangay Sabang Civic Assistant');

    // Drag from header to move it
    fireEvent.mouseDown(headerTitle, { clientX: 400, clientY: 400, button: 0 });
    fireEvent(window, new MouseEvent('mousemove', { clientX: 200, clientY: 150 }));
    fireEvent(window, new MouseEvent('mouseup'));

    // Container should have custom inline positioning and not have default bottom/right classes
    expect(container).not.toHaveClass('bottom-5', 'right-5');
    expect(container.style.left).toBeDefined();

    // Click close button
    const closeBtn = screen.getByRole('button', { name: /Close chat/i });
    fireEvent.click(closeBtn);

    // Chat dialog is closed and container resets to default place
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(container).toHaveClass('bottom-5', 'right-5');
    expect(container.style.left).toBe('');
    expect(container.style.top).toBe('');
  });

  it('resets to default position when user presses Escape key after moving the widget', () => {
    render(<EcoBotWidget />);
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    const container = screen.getByTestId('ecobot-container');
    const headerTitle = screen.getByText('Barangay Sabang Civic Assistant');

    // Drag to reposition
    fireEvent.mouseDown(headerTitle, { clientX: 400, clientY: 400, button: 0 });
    fireEvent(window, new MouseEvent('mousemove', { clientX: 250, clientY: 180 }));
    fireEvent(window, new MouseEvent('mouseup'));

    expect(container).not.toHaveClass('bottom-5', 'right-5');

    // Press Escape
    fireEvent.keyDown(document, { key: 'Escape' });

    // Chat dialog is closed and container resets to default place
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(container).toHaveClass('bottom-5', 'right-5');
    expect(container.style.left).toBe('');
    expect(container.style.top).toBe('');
  });

  it('escapes raw HTML and script payloads in bot messages as plaintext', async () => {
    vi.spyOn(apiClient, 'queryEcoBot').mockResolvedValue({
      reply: '<script>alert(1)</script> and <img src=x onerror=alert(1)> and **bold**',
      is_from_cache: false,
      is_fallback: false,
      model_used: 'test',
    });

    const { container } = render(<EcoBotWidget />);
    fireEvent.click(screen.getByRole('button', { name: /Open EcoBot Chat Assistant/i }));

    const input = screen.getByPlaceholderText(/Tanungin si EcoBot/i);
    fireEvent.change(input, { target: { value: '<script>alert(1)</script>' } });
    fireEvent.click(screen.getByRole('button', { name: /Send message to EcoBot/i }));

    await waitFor(() => {
      expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    });

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
  });
});

