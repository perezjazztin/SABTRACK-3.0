import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import AwarenessHubPage from '@/app/resident/awareness/page';

const completedArticleId = 'article-sdgs-sabtrack';
const readingStatus = {
  completed_article_ids: [] as string[],
  awards_today: 0,
  daily_limit: 20,
  points_per_article: 5,
  minimum_read_seconds: 20,
};

let statusResponse: typeof readingStatus;
let openSessions: Array<{
  article_id: string;
  session_id: string | null;
  opened_at: string | null;
  already_read: boolean;
}>;
let completionResponse: {
  article_id: string;
  status: 'AWARDED' | 'ALREADY_READ' | 'DAILY_LIMIT_REACHED';
  points_awarded: number;
  awards_today: number;
};
let statusFailure: boolean;
let fetchSpy: ReturnType<typeof vi.fn>;

function jsonResponse(data: unknown, ok = true) {
  return {
    ok,
    status: ok ? 200 : 500,
    json: async () => data,
  };
}

async function waitForStatusLoad() {
  await screen.findByText((_, el) => {
    if (!el || el.tagName !== 'P') return false;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return /^\d+$/.test(text);
  });
}

function expandAllGuidesIfCollapsed() {
  const showAllBtn = screen.queryByRole('button', { name: /Show all \d+ guides/i });
  if (showAllBtn) {
    fireEvent.click(showAllBtn);
  }
}

describe('AwarenessHubPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    statusResponse = { ...readingStatus };
    openSessions = [];
    completionResponse = {
      article_id: completedArticleId,
      status: 'AWARDED',
      points_awarded: 5,
      awards_today: 1,
    };
    statusFailure = false;
    fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/gamification/article-reading/status')) {
        return statusFailure
          ? jsonResponse({ detail: 'Reading status unavailable.' }, false)
          : jsonResponse(statusResponse);
      }
      if (url.includes('/api/v1/gamification/article-reading/open')) {
        const request = JSON.parse(String(init?.body)) as { article_id: string };
        const session = {
          article_id: request.article_id,
          session_id: `session-${openSessions.length + 1}`,
          opened_at: '2026-11-01T13:00:00Z',
          already_read: false,
        };
        openSessions.push(session);
        return jsonResponse(session);
      }
      if (url.includes('/api/v1/gamification/article-reading/complete')) {
        if (completionResponse.status === 'AWARDED') {
          statusResponse = {
            ...statusResponse,
            awards_today: completionResponse.awards_today,
            completed_article_ids: Array.from(
              new Set([...statusResponse.completed_article_ids, completionResponse.article_id])
            ),
          };
        } else if (completionResponse.status === 'DAILY_LIMIT_REACHED') {
          statusResponse = {
            ...statusResponse,
            awards_today: completionResponse.awards_today,
          };
        }
        return jsonResponse(completionResponse);
      }
      if (url.includes('/api/v1/gamification/awareness/status')) {
        return jsonResponse({
          resource_points: {},
          daily_points_today: 0,
          daily_limit: 20,
          interval_seconds: 45,
          max_points_per_resource: 5,
        });
      }
      if (url.includes('/api/v1/gamification/awareness/heartbeat')) {
        const body = JSON.parse(String(init?.body || '{}'));
        return jsonResponse({
          resource_id: body.resource_id,
          status: 'AWARDED',
          points_awarded: 1,
          points_earned: 1,
          max_points: 5,
          daily_points_today: 1,
          daily_limit: 20,
          total_points: 6,
        });
      }
      if (url.includes('/api/v1/gamification/my-points')) {
        return jsonResponse({
          total_points: 6,
          tier: 'Bronze',
          verified_activities_count: 0,
          ledger_history: [],
          recent_claims: [],
        });
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders AwarenessHub header, topic tabs, and segregation matrix', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    expect(screen.getByRole('heading', { name: 'AwarenessHub' })).toBeInTheDocument();
    expect(screen.getByText(/Waste, SDGs & climate action/i)).toBeInTheDocument();
    expect(screen.getByText(/SAB-Points earned today/i)).toBeInTheDocument();
    expect(screen.getByText(/What goes in which bin/i)).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: /All topics/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Watch & learn/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Waste segregation/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /SDGs & RA 9003/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Home composting/i })).toBeInTheDocument();

    expect(screen.getByRole('tab', { name: /Biodegradable/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Recyclables/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Residual Waste/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Special \/ Hazardous/i })).toBeInTheDocument();
  });

  it('renders educational resources including video guides and SDG articles', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();
    expandAllGuidesIfCollapsed();

    expect(
      screen.getByText(/Sustainable Development Goals \(SDGs\) & Digital Governance/i)
    ).toBeInTheDocument();

    expect(
      screen.getAllByText(/RA 9003: Ecological Solid Waste Management Act/i).length
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(/Backyard & Apartment Composting Guide/i)
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Gabay: Tamang Pagtatapon at Paghihiwalay ng Basura/i).length
    ).toBeGreaterThan(0);
  });

  it('renders verified video catalog and playlist with curated resources', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    expect(screen.getByRole('heading', { name: /Watch and learn/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Segregation & the 3Rs/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/RA 9003 guidelines/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Home composting/i).length).toBeGreaterThan(0);
  });

  it('filters resources when a category tab is clicked', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    const compostingTab = screen.getByRole('tab', { name: /Home composting/i });
    fireEvent.click(compostingTab);

    expect(
      screen.getByText(/Backyard & Apartment Composting Guide/i)
    ).toBeInTheDocument();

    expect(
      screen.queryByText(/Sustainable Development Goals \(SDGs\) & Digital Governance/i)
    ).not.toBeInTheDocument();
  });

  it('opens and closes reader modal when Watch here or Read here is clicked', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    const openButtons = screen.getAllByRole('button', { name: /^(Watch|Read) here:/i });
    expect(openButtons.length).toBeGreaterThan(0);

    fireEvent.click(openButtons[0]);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Key takeaways/i)).toBeInTheDocument();

    const closeButton = screen.getAllByRole('button', { name: /Close guide/i })[0];
    fireEvent.click(closeButton);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders direct YouTube external links on video cards pointing to YouTube URLs', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();
    expandAllGuidesIfCollapsed();

    const watchVideoLinks = screen.getAllByRole('link', { name: /Watch on YouTube:/i });
    expect(watchVideoLinks.length).toBeGreaterThan(0);

    watchVideoLinks.forEach((link) => {
      expect(link).toHaveAttribute('href');
      expect(link.getAttribute('href')).toMatch(/^https:\/\/(www\.)?youtube\.com/);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  it('provides a direct "Watch video on YouTube" link inside the video details modal', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    const watchHereButtons = screen.getAllByRole('button', { name: /^Watch here:/i });
    expect(watchHereButtons.length).toBeGreaterThan(0);
    fireEvent.click(watchHereButtons[0]);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    const modalVideoLink = within(dialog).getByRole('link', { name: /Watch video on YouTube/i });
    expect(modalVideoLink).toBeInTheDocument();
    expect(modalVideoLink.getAttribute('href')).toMatch(/^https:\/\/(www\.)?youtube\.com/);
    expect(modalVideoLink).toHaveAttribute('target', '_blank');
  });

  it('renders direct "Original source" links on article cards pointing to verified reliable sources', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();
    expandAllGuidesIfCollapsed();

    const readGuideLinks = screen.getAllByRole('link', { name: /Read the original source:/i });
    expect(readGuideLinks.length).toBeGreaterThan(0);

    const authorizedDomains = [
      'officialgazette.gov.ph',
      'emb.gov.ph',
      'epa.gov',
      'ecobricks.org',
      'sdgs.un.org',
      'lawphil.net',
    ];

    readGuideLinks.forEach((link) => {
      expect(link).toHaveAttribute('href');
      const href = link.getAttribute('href')!;
      expect(href).toMatch(/^https:\/\//);
      const isAuthorized = authorizedDomains.some((domain) => href.includes(domain));
      expect(isAuthorized).toBe(true);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  it('ensures that all external resource links are unique across videos and articles', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();
    expandAllGuidesIfCollapsed();

    const watchLinks = screen.getAllByRole('link', { name: /Watch on YouTube:/i });
    const readLinks = screen.getAllByRole('link', { name: /Read the original source:/i });

    const allUrls = [
      ...watchLinks.map((l) => l.getAttribute('href')),
      ...readLinks.map((l) => l.getAttribute('href')),
    ];

    expect(allUrls.length).toBeGreaterThan(0);

    const uniqueUrls = new Set(allUrls);
    expect(uniqueUrls.size).toBe(allUrls.length);
  });

  it('displays verified source information inside the article details modal', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    const sdgTab = screen.getByRole('tab', { name: /SDGs & RA 9003/i });
    fireEvent.click(sdgTab);

    const readHereButtons = screen.getAllByRole('button', { name: /^Read here:/i });
    fireEvent.click(readHereButtons[0]);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Source')).toBeInTheDocument();

    const officialSourceLink = within(dialog).getByRole('link', {
      name: /Read the full official source/i,
    });
    expect(officialSourceLink).toBeInTheDocument();
    expect(officialSourceLink.getAttribute('href')).toMatch(/^https:\/\//);
    expect(officialSourceLink).toHaveAttribute('target', '_blank');
  });

  it('renders the Citizen Action Checklist with practical daily household habits', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    expect(screen.getByText(/Your daily checklist/i)).toBeInTheDocument();
    expect(screen.getByText(/Drain all liquids first/i)).toBeInTheDocument();
    expect(screen.getByText(/Banlawan at patuyuin \(rinse and dry\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Flatten cardboard and crush bottles/i)).toBeInTheDocument();
    expect(screen.getByText(/Set bins out 30 minutes before pickup/i)).toBeInTheDocument();
    expect(screen.getByText(/Isolate batteries and broken glass/i)).toBeInTheDocument();
    expect(screen.getByText(/Compost leaves instead of burning/i)).toBeInTheDocument();

    const firstHabitCheckbox = screen.getByRole('checkbox', { name: /Drain all liquids first/i });
    expect(firstHabitCheckbox).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(firstHabitCheckbox);
    expect(firstHabitCheckbox).toHaveAttribute('aria-checked', 'true');
  });

  it('renders the FAQ section and toggles answers open and closed when clicked', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    expect(screen.getByText(/Common questions/i)).toBeInTheDocument();

    const firstFaqButton = screen.getByRole('button', {
      name: /Why does Barangay Sabang enforce the strict "No Segregation, No Collection" rule\?/i,
    });
    expect(firstFaqButton).toBeInTheDocument();
    expect(firstFaqButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(firstFaqButton);
    expect(firstFaqButton).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByText(/Section 21 and Section 48 of Republic Act 9003/i)
    ).toBeInTheDocument();

    fireEvent.click(firstFaqButton);
    expect(firstFaqButton).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByText(/Section 21 and Section 48 of Republic Act 9003/i)
    ).not.toBeInTheDocument();
  });

  it('renders expanded guides including EPR Act, Clean Air Act, and E-Waste safety', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();
    expandAllGuidesIfCollapsed();

    expect(
      screen.getByText(/RA 11898: Extended Producer Responsibility \(EPR\) Act of 2022/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Health Hazards of Open Burning \(Pagsisiga\) & Clean Air Act/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Electronic Waste \(E-Waste\) & Household Hazardous Materials Protocol/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Materials Recovery Facility \(MRF\) Operations & Circular Economy/i)
    ).toBeInTheDocument();
  });

  it('renders Barangay Sabang sustainability benchmarks and metrics framework', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    expect(screen.getByText(/Sabang’s waste targets/i)).toBeInTheDocument();
    expect(screen.getByText(/Landfill diversion target/i)).toBeInTheDocument();
    expect(screen.getByText(/Open burning tolerance/i)).toBeInTheDocument();
  });

  it('triggers awareness heartbeat and displays celebratory point toast when 45s timer completes', async () => {
    render(<AwarenessHubPage />);
    await waitForStatusLoad();

    vi.useFakeTimers();

    const openButtons = screen.getAllByRole('button', { name: /^(Watch|Read) here:/i });
    fireEvent.click(openButtons[0]);

    expect(screen.getByText(/Earning SAB-Points/i)).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/0 \/ 5 pts/i)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(46000);
    });

    expect(screen.getByText(/\+1 SAB-Point earned \(1 \/ 5\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Balance: 6 SAB-Points/i)).toBeInTheDocument();
    expect(screen.getAllByText(/1 \/ 5 pts/i).length).toBeGreaterThan(0);
  });

  it('portals Watch here and Read here dialogs to document.body and normalizes YouTube watch URLs', async () => {
    window.localStorage.setItem(
      'sabtrack_awareness_catalog_v2',
      JSON.stringify([
        {
          id: 'video-custom-test-1',
          category: 'VIDEOS',
          type: 'video',
          title: 'Custom Barangay Watch Guide',
          subtitle: 'Staff uploaded video using a standard watch URL.',
          durationOrReadTime: '4 min watch',
          badge: 'Verified Video Guide',
          badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
          externalWatchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          summary: 'Custom video summary.',
          content: ['Custom video description paragraph.'],
          keyTakeaways: ['Watch and learn cleanly.'],
          isPublished: true,
        },
        {
          id: 'article-custom-test-1',
          category: 'SEGREGATION',
          type: 'article',
          title: 'Custom Barangay Reading Guide',
          subtitle: 'Staff uploaded article.',
          durationOrReadTime: '3 min read',
          badge: 'Staff Curated Guide',
          badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
          summary: 'Fallback article summary text.',
          content: [],
          keyTakeaways: [],
          isPublished: true,
        },
      ])
    );

    try {
      render(<AwarenessHubPage />);
      await waitForStatusLoad();

      fireEvent.click(screen.getByRole('button', { name: 'Watch here: Custom Barangay Watch Guide' }));
      const videoDialog = screen.getByRole('dialog');
      expect(videoDialog.parentElement).toBe(document.body);
      const iframe = within(videoDialog).getByTitle('Custom Barangay Watch Guide');
      expect(iframe).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');

      fireEvent.click(within(videoDialog).getAllByRole('button', { name: /Close guide/i })[0]);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Read here: Custom Barangay Reading Guide' }));
      const articleDialog = screen.getByRole('dialog');
      expect(articleDialog.parentElement).toBe(document.body);
      expect(within(articleDialog).getByText('Fallback article summary text.')).toBeInTheDocument();
    } finally {
      window.localStorage.removeItem('sabtrack_awareness_catalog_v2');
    }
  });
});
