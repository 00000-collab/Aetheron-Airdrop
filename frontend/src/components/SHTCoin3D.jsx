import { Component, lazy, Suspense, useEffect, useState } from 'react';

const LazyCoinCanvas = lazy(() => import('./SHTCoin3DCanvas'));

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function isWebGLAvailable() {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function CssCoinFallback({ size, reducedMotion }) {
  return (
    <div
      className={`sht-css-coin ${reducedMotion ? 'sht-css-coin-static' : ''}`}
      style={{ width: size, height: size }}
      aria-label="AETHERON AIRDROP coin"
    >
      <img
        src="/aetheron-logo.png"
        alt="AETHERON AIRDROP"
        width={size * 0.84}
        height={size * 0.84}
        style={{ borderRadius: '50%', objectFit: 'cover' }}
      />
    </div>
  );
}

/**
 * Interactive 3D SHT coin with lazy-loaded Three.js canvas,
 * prefers-reduced-motion support, and CSS 3D fallback when WebGL is unavailable.
 */
export default function SHTCoin3D({ size = 140 }) {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [webglOk, setWebglOk] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      setReducedMotion(mq.matches);
      const onChange = (e) => setReducedMotion(e.matches);
      mq.addEventListener?.('change', onChange);
      setWebglOk(isWebGLAvailable());
      return () => mq.removeEventListener?.('change', onChange);
    }
    setWebglOk(isWebGLAvailable());
  }, []);

  if (reducedMotion) {
    return (
      <div className="sht-coin-3d-wrap" style={{ width: size, height: size }}>
        <img
          src="/aetheron-logo.png"
          alt="AETHERON AIRDROP"
          width={size * 0.88}
          height={size * 0.88}
          style={{ borderRadius: '50%', objectFit: 'cover' }}
        />
      </div>
    );
  }

  const fallback = <CssCoinFallback size={size} reducedMotion={reducedMotion} />;

  if (!webglOk) {
    return (
      <div className="sht-coin-3d-wrap" style={{ width: size, height: size }}>
        {fallback}
      </div>
    );
  }

  return (
    <div
      className="sht-coin-3d-wrap"
      style={{ width: size, height: size }}
      title="Drag to rotate SHT coin"
    >
      <WebGLErrorBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <LazyCoinCanvas autoRotate={!reducedMotion} />
        </Suspense>
      </WebGLErrorBoundary>
    </div>
  );
}
