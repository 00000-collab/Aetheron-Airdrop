import { useRef, useMemo, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

function createCoinFaceTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const drawFrame = (img) => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, size, size);

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, 224, 0, Math.PI * 2);
      ctx.clip();
      const aspect = img.width / img.height;
      let drawW = size * 0.92;
      let drawH = drawW / aspect;
      if (drawH < size * 0.92) {
        drawH = size * 0.92;
        drawW = drawH * aspect;
      }
      ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
      ctx.restore();
    }

    // Outer metallic ring
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 234, 0, Math.PI * 2);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 14;
    ctx.stroke();

    // Inner subtle ring
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 220, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 4;
    ctx.stroke();
  };

  drawFrame(null);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    drawFrame(img);
    texture.needsUpdate = true;
  };
  img.src = '/aetheron-logo.png';

  return texture;
}

function CoinMesh({ autoRotate }) {
  const groupRef = useRef(null);
  const faceTexture = useMemo(() => createCoinFaceTexture(), []);

  useEffect(() => {
    return () => {
      faceTexture.dispose();
    };
  }, [faceTexture]);

  useFrame((_, delta) => {
    if (autoRotate && groupRef.current) {
      groupRef.current.rotation.y += delta * 0.55;
    }
  });

  return (
    <group ref={groupRef} rotation={[0.18, 0, 0]}>
      {/* Coin cylinder body */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1.35, 1.35, 0.22, 64]} />
        <meshStandardMaterial
          color="#d4a017"
          metalness={0.82}
          roughness={0.26}
        />
      </mesh>
      {/* Front face */}
      <mesh position={[0, 0, 0.112]}>
        <circleGeometry args={[1.32, 64]} />
        <meshStandardMaterial
          map={faceTexture}
          metalness={0.35}
          roughness={0.4}
        />
      </mesh>
      {/* Back face */}
      <mesh position={[0, 0, -0.112]} rotation={[0, Math.PI, 0]}>
        <circleGeometry args={[1.32, 64]} />
        <meshStandardMaterial
          map={faceTexture}
          metalness={0.35}
          roughness={0.4}
        />
      </mesh>
    </group>
  );
}

export default function SHTCoin3DCanvas({ autoRotate = true }) {
  return (
    <Canvas
      camera={{ position: [0, 0, 4.1], fov: 40 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      style={{ width: '100%', height: '100%' }}
    >
      <ambientLight intensity={0.8} />
      <directionalLight position={[4, 5, 5]} intensity={1.6} color="#fff7d6" />
      <directionalLight position={[-4, -3, 3]} intensity={0.7} color="#a78bfa" />
      <pointLight position={[0, 0, 4]} intensity={0.6} color="#ffffff" />
      <CoinMesh autoRotate={autoRotate} />
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        rotateSpeed={0.8}
        dampingFactor={0.08}
        enableDamping
      />
    </Canvas>
  );
}
