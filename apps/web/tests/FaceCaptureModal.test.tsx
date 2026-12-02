import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import FaceCaptureModal from '@/components/verification/FaceCaptureModal';

function createFaceFrameData({
  centerX = 60,
  halfWidth = 24,
  topY = 22,
  bottomY = 68,
  blinkFrame = false,
  blinkProgress,
  faceRgb = [200, 150, 120] as [number, number, number],
  wallRgb = [195, 195, 195] as [number, number, number],
}: {
  centerX?: number;
  halfWidth?: number;
  topY?: number;
  bottomY?: number;
  blinkFrame?: boolean;
  blinkProgress?: number;
  faceRgb?: [number, number, number];
  wallRgb?: [number, number, number];
} = {}) {
  const data = new Uint8ClampedArray(120 * 90 * 4);
  const eyeYMin = Math.round(topY + (bottomY - topY) * 0.28);
  const eyeYMax = Math.round(topY + (bottomY - topY) * 0.48);
  const blinkAlpha = blinkProgress ?? (blinkFrame ? 1 : 0);
  for (let y = 0; y < 90; y++) {
    for (let x = 0; x < 120; x++) {
      const idx = (y * 120 + x) * 4;
      const inFace = y >= topY && y <= bottomY && Math.abs(x - centerX) <= halfWidth;
      // Add 2x2 facial edge texture so both step-2 variance and edge clarity avoid Nyquist aliasing
      const edgePattern = (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0 ? 18 : -18;
      if (inFace) {
        const baseR = Math.min(240, faceRgb[0] + edgePattern);
        const baseG = Math.min(230, faceRgb[1] + edgePattern);
        const baseB = Math.min(210, faceRgb[2] + edgePattern);
        const inEyes =
          blinkAlpha > 0 && y >= eyeYMin && y <= eyeYMax && Math.abs(x - centerX) <= 12;
        data[idx] = inEyes ? Math.round(baseR + (70 - baseR) * blinkAlpha) : baseR;
        data[idx + 1] = inEyes ? Math.round(baseG + (55 - baseG) * blinkAlpha) : baseG;
        data[idx + 2] = inEyes ? Math.round(baseB + (45 - baseB) * blinkAlpha) : baseB;
      } else {
        data[idx] = wallRgb[0];
        data[idx + 1] = wallRgb[1];
        data[idx + 2] = wallRgb[2];
      }
      data[idx + 3] = 255;
    }
  }
  return data;
}

describe('FaceCaptureModal Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    // Mock navigator.mediaDevices
    Object.defineProperty(navigator, 'mediaDevices', {
      writable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders interactive pose instructions and liveness checklist', () => {
    const handleCapture = vi.fn();
    const handleClose = vi.fn();
    render(<FaceCaptureModal isOpen={true} onCapture={handleCapture} onClose={handleClose} />);

    expect(screen.getAllByText(/Look straight at the camera/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Look to the left/i)).toBeInTheDocument();
    expect(screen.getByText(/Look to the right/i)).toBeInTheDocument();
    expect(screen.getByText(/Move closer to the camera/i)).toBeInTheDocument();
    expect(screen.getByText(/Move slightly farther away/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Ensure that the entire face is visible/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Maintain proper lighting during capture/i)).toBeInTheDocument();
    expect(screen.getByText(/Blink naturally/i)).toBeInTheDocument();
  });

  it('captures one instruction per click and invokes onCapture on the final step', async () => {
    const handleCapture = vi.fn();
    const handleClose = vi.fn();
    render(<FaceCaptureModal isOpen={true} onCapture={handleCapture} onClose={handleClose} />);

    // Steps 1 to 5 advance one instruction at a time without ending the whole session
    for (let step = 1; step <= 5; step++) {
      const stepBtn = screen.getByRole('button', { name: new RegExp(`Capture Pose \\(${step}/6\\)`, 'i') });
      expect(stepBtn).toBeInTheDocument();
      fireEvent.click(stepBtn);
      expect(handleCapture).not.toHaveBeenCalled();
    }

    // Final step button completes the session and triggers onCapture
    const finalBtn = screen.getByRole('button', { name: /Capture Face Photo/i });
    expect(finalBtn).toBeInTheDocument();
    fireEvent.click(finalBtn);

    await waitFor(() => {
      expect(handleCapture).toHaveBeenCalledTimes(1);
    });
  });

  it('calls onClose when Cancel button is clicked', () => {
    const handleCapture = vi.fn();
    const handleClose = vi.fn();
    render(<FaceCaptureModal isOpen={true} onCapture={handleCapture} onClose={handleClose} />);

    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(handleClose).toHaveBeenCalled();
  });

  it('does not trigger capture automatically without user action', async () => {
    vi.useFakeTimers();
    const handleCapture = vi.fn();
    const handleClose = vi.fn();
    render(<FaceCaptureModal isOpen={true} onCapture={handleCapture} onClose={handleClose} />);

    // Fast-forward 10 seconds — should NOT auto-advance or auto-capture
    vi.advanceTimersByTime(10000);

    expect(handleCapture).not.toHaveBeenCalled();
    // Modal stays on the first instruction waiting for user adherence
    expect(screen.getByText(/Center your face/i)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('provides per-instruction capture button for each pose step', async () => {
    const handleCapture = vi.fn();
    const handleClose = vi.fn();
    render(<FaceCaptureModal isOpen={true} onCapture={handleCapture} onClose={handleClose} />);

    const stepCaptureBtn = screen.getByRole('button', { name: /Capture Pose \(1\/6\)/i });
    expect(stepCaptureBtn).toBeInTheDocument();
    expect(stepCaptureBtn).toBeEnabled();
  });

  it('omits Active Liveness Progression and renders direct scan UI when in login mode', () => {
    const handleCapture = vi.fn();
    const handleClose = vi.fn();
    render(
      <FaceCaptureModal
        isOpen={true}
        onCapture={handleCapture}
        onClose={handleClose}
        mode="login"
      />
    );

    expect(screen.getByRole('heading', { name: /Facial Verification Sign In/i })).toBeInTheDocument();
    expect(screen.queryByText(/Active Liveness Progression/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Blink Verification/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Look straight & blink naturally/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Look to the left/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Look to the right/i)).not.toBeInTheDocument();
  });

  it('auto-captures in login mode only after steady hold + blink and post-blink reopen pause', async () => {
    vi.useFakeTimers();
    let frameBytes = createFaceFrameData({ centerX: 60 });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: frameBytes }),
    }) as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['captured_face'], { type: 'image/jpeg' }));
    });

    const handleCapture = vi.fn();
    const handleClose = vi.fn();
    const { container } = render(
      <FaceCaptureModal
        isOpen={true}
        onCapture={handleCapture}
        onClose={handleClose}
        mode="login"
      />
    );

    // Let camera init resolve and attach video dimensions
    await act(async () => {
      await Promise.resolve();
    });
    const video = container.querySelector('video')!;
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true });

    // During initial 1000ms settle + first 720ms steady hold, blinking must NOT rush capture
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600);
    });
    expect(handleCapture).not.toHaveBeenCalled();

    // Holding straight for 5+ seconds WITHOUT blinking must NOT auto-capture
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(handleCapture).not.toHaveBeenCalled();

    // Simulate natural eye blink on next analysis tick
    frameBytes = createFaceFrameData({ centerX: 60, blinkFrame: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    // Post-blink 600ms reopen pause keeps it from snapping mid-blink
    expect(screen.getAllByText(/Blink Verified/i).length).toBeGreaterThan(0);
    expect(handleCapture).not.toHaveBeenCalled();

    // After 600ms reopen delay, capture fires automatically
    frameBytes = createFaceFrameData({ centerX: 60, blinkFrame: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(handleCapture).toHaveBeenCalledTimes(1);
  });

  it('completes all registration liveness steps and captures automatically when user follows prompts', async () => {
    vi.useFakeTimers();
    let frameBytes = createFaceFrameData({ centerX: 60, halfWidth: 22 });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: frameBytes }),
    }) as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['pose_face'], { type: 'image/jpeg' }));
    });

    const handleCapture = vi.fn();
    const { container } = render(
      <FaceCaptureModal isOpen={true} onCapture={handleCapture} onClose={vi.fn()} />
    );

    await act(async () => {
      await Promise.resolve();
    });
    const video = container.querySelector('video')!;
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true });

    // Step 1: Center — after 1300ms (1000ms cooldown + ~3 frames), still holding (not rushed)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    expect(screen.getByText(/Step 1 of 6/i)).toBeInTheDocument();

    // Finish Step 1 -> Step 2 (Look left)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(screen.getByText(/Step 2 of 6/i)).toBeInTheDocument();

    // Staying straight on Step 2 for 3s WITHOUT looking left must NOT advance
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getByText(/Step 2 of 6/i)).toBeInTheDocument();

    // Step 2: Turn left (realistic subtle 3px head turn) and hold steady -> Step 3 (Look right)
    frameBytes = createFaceFrameData({ centerX: 56, halfWidth: 20 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(screen.getByText(/Step 3 of 6/i)).toBeInTheDocument();

    // Step 3: Turn right (realistic subtle 3px right turn) and hold steady -> Step 4 (Move closer)
    frameBytes = createFaceFrameData({ centerX: 64, halfWidth: 20 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(screen.getByText(/Step 4 of 6/i)).toBeInTheDocument();

    // Step 4: Move closer (modest ~15% lean-in) and hold steady -> Step 5 (Move farther)
    frameBytes = createFaceFrameData({ centerX: 60, halfWidth: 26 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(screen.getByText(/Step 5 of 6/i)).toBeInTheDocument();

    // Step 5: Move farther (smaller face) and hold steady -> Step 6 (Blink naturally)
    frameBytes = createFaceFrameData({ centerX: 60, halfWidth: 16 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(screen.getByText(/Step 6 of 6/i)).toBeInTheDocument();

    // Staying centered on Step 6 for 4s WITHOUT blinking must NOT auto-capture
    frameBytes = createFaceFrameData({ centerX: 60, halfWidth: 22 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(screen.getByText(/Step 6 of 6/i)).toBeInTheDocument();
    expect(handleCapture).not.toHaveBeenCalled();

    // Blink -> Liveness Verified -> auto-capture after 900ms pause
    frameBytes = createFaceFrameData({ centerX: 60, halfWidth: 22, blinkFrame: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(screen.getAllByText(/Liveness Verified/i).length).toBeGreaterThan(0);
    expect(handleCapture).not.toHaveBeenCalled();

    frameBytes = createFaceFrameData({ centerX: 60, halfWidth: 22, blinkFrame: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(950);
    });
    expect(handleCapture).toHaveBeenCalledTimes(1);
    expect(handleCapture.mock.calls[0][1]?.length).toBe(5);
  });

  it('auto-captures in login mode even when user face sits higher in the frame', async () => {
    vi.useFakeTimers();
    let frameBytes = createFaceFrameData({ centerX: 60, topY: 14, bottomY: 52 });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: frameBytes }),
    }) as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['high_face'], { type: 'image/jpeg' }));
    });

    const handleCapture = vi.fn();
    const { container } = render(
      <FaceCaptureModal
        isOpen={true}
        onCapture={handleCapture}
        onClose={vi.fn()}
        mode="login"
      />
    );

    await act(async () => {
      await Promise.resolve();
    });
    const video = container.querySelector('video')!;
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(handleCapture).not.toHaveBeenCalled();

    // Blink inside elevated eye band (y: 25..32, above old hardcoded y: 32..48)
    frameBytes = createFaceFrameData({ centerX: 60, topY: 14, bottomY: 52, blinkFrame: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(screen.getAllByText(/Blink Verified/i).length).toBeGreaterThan(0);

    frameBytes = createFaceFrameData({ centerX: 60, topY: 14, bottomY: 52, blinkFrame: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(handleCapture).toHaveBeenCalledTimes(1);
  });

  it('auto-captures in login mode on a gradual multi-frame gentle blink using open-eye baseline', async () => {
    vi.useFakeTimers();
    let frameBytes = createFaceFrameData({ centerX: 60 });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: frameBytes }),
    }) as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['gentle_blink'], { type: 'image/jpeg' }));
    });

    const handleCapture = vi.fn();
    const { container } = render(
      <FaceCaptureModal
        isOpen={true}
        onCapture={handleCapture}
        onClose={vi.fn()}
        mode="login"
      />
    );

    await act(async () => {
      await Promise.resolve();
    });
    const video = container.querySelector('video')!;
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(handleCapture).not.toHaveBeenCalled();

    // Small per-frame steps (< 26 frame-to-frame) accumulate against openEyeFrameRef
    for (const blinkProgress of [0.08, 0.16, 0.24, 0.34]) {
      frameBytes = createFaceFrameData({ centerX: 60, blinkProgress });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(80);
      });
    }
    expect(screen.getAllByText(/Blink Verified/i).length).toBeGreaterThan(0);

    frameBytes = createFaceFrameData({ centerX: 60 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(handleCapture).toHaveBeenCalledTimes(1);
  });

  it('auto-captures in login mode under cool-tinted lighting when skin cr dips below 129', async () => {
    vi.useFakeTimers();
    const coolFaceRgb: [number, number, number] = [138, 152, 178];
    let frameBytes = createFaceFrameData({ centerX: 60, faceRgb: coolFaceRgb });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: frameBytes }),
    }) as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['cool_light_login'], { type: 'image/jpeg' }));
    });

    const handleCapture = vi.fn();
    const { container } = render(
      <FaceCaptureModal
        isOpen={true}
        onCapture={handleCapture}
        onClose={vi.fn()}
        mode="login"
      />
    );

    await act(async () => {
      await Promise.resolve();
    });
    const video = container.querySelector('video')!;
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(handleCapture).not.toHaveBeenCalled();

    frameBytes = createFaceFrameData({ centerX: 60, faceRgb: coolFaceRgb, blinkFrame: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(screen.getAllByText(/Blink Verified/i).length).toBeGreaterThan(0);

    frameBytes = createFaceFrameData({ centerX: 60, faceRgb: coolFaceRgb, blinkFrame: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });
    expect(handleCapture).toHaveBeenCalledTimes(1);
  });
});
