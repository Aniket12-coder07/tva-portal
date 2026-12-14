import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { ThemePalette } from '../../theme/ThemeContext';
import { TvaStaticEmblem } from './TvaStaticEmblem';

interface TvaSceneProps {
  palette: ThemePalette;
  isMobileViewport: boolean;
  prefersReducedMotion: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface OriginalLogoMedallionProps {
  palette: ThemePalette;
  isMobileViewport: boolean;
  prefersReducedMotion: boolean;
}

const OriginalLogoMedallion: React.FC<OriginalLogoMedallionProps> = ({
  palette,
  isMobileViewport,
  prefersReducedMotion,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const texture = useLoader(THREE.TextureLoader, '/tva-logo.png');
  const [pointerTarget, setPointerTarget] = useState({ x: 0, y: 0 });

  useMemo(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = isMobileViewport ? 2 : 8;
  }, [texture, isMobileViewport]);

  useEffect(() => {
    if (prefersReducedMotion || isMobileViewport) return;
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      setPointerTarget({ x: nx, y: ny });
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [prefersReducedMotion, isMobileViewport]);

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    if (prefersReducedMotion) {
      groupRef.current.rotation.set(0, 0, 0);
      return;
    }

    // Slow continuous rotation of the original TVA logo medallion
    groupRef.current.rotation.y += delta * 0.35;

    if (isMobileViewport) {
      const t = state.clock.getElapsedTime();
      groupRef.current.rotation.x = Math.sin(t * 0.6) * 0.08;
      groupRef.current.rotation.z = Math.cos(t * 0.45) * 0.04;
    } else {
      const targetX = -pointerTarget.y * 0.16;
      const targetZ = -pointerTarget.x * 0.08;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        targetX,
        0.06
      );
      groupRef.current.rotation.z = THREE.MathUtils.lerp(
        groupRef.current.rotation.z,
        targetZ,
        0.06
      );
    }
  });

  const radius = isMobileViewport ? 1.25 : 1.55;
  const thickness = isMobileViewport ? 0.1 : 0.14;
  const segments = isMobileViewport ? 48 : 72;

  return (
    <group ref={groupRef}>
      {/* Metallic theme-tinted 3D coin rim */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius, radius, thickness, segments]} />
        <meshStandardMaterial
          color={palette.accent}
          metalness={0.78}
          roughness={0.24}
        />
      </mesh>

      {/* Outer subtle bezel ring */}
      <mesh position={[0, 0, thickness / 2 + 0.002]}>
        <ringGeometry args={[radius * 0.96, radius * 1.01, segments]} />
        <meshStandardMaterial
          color={palette.accent}
          metalness={0.85}
          roughness={0.2}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Front face: Original TVA Logo */}
      <mesh position={[0, 0, thickness / 2 + 0.004]}>
        <circleGeometry args={[radius * 0.97, segments]} />
        <meshBasicMaterial map={texture} transparent />
      </mesh>

      {/* Back face: Original TVA Logo */}
      <mesh position={[0, 0, -(thickness / 2 + 0.004)]} rotation={[0, Math.PI, 0]}>
        <circleGeometry args={[radius * 0.97, segments]} />
        <meshBasicMaterial map={texture} transparent />
      </mesh>
    </group>
  );
};

const AmbientParticles: React.FC<{
  color: string;
  count: number;
  prefersReducedMotion: boolean;
}> = ({ color, count, prefersReducedMotion }) => {
  const pointsRef = useRef<THREE.Points>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 12;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 8;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 6 - 1.5;
    }
    return arr;
  }, [count]);

  useFrame((_, delta) => {
    if (!pointsRef.current || prefersReducedMotion) return;
    pointsRef.current.rotation.y += delta * 0.03;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={count}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        color={color}
        size={0.045}
        transparent
        opacity={0.55}
        sizeAttenuation
      />
    </points>
  );
};

export const TvaScene: React.FC<TvaSceneProps> = ({
  palette,
  isMobileViewport,
  prefersReducedMotion,
}) => {
  return (
    <SceneErrorBoundary
      fallback={
        <div className="flex h-full w-full items-center justify-center">
          <TvaStaticEmblem compact={isMobileViewport} />
        </div>
      }
    >
      <Canvas
        dpr={isMobileViewport ? [1, 1.25] : [1, 2]}
        camera={{ position: [0, 0, 5.2], fov: 42 }}
        gl={{ antialias: !isMobileViewport, alpha: true, powerPreference: 'high-performance' }}
        className="h-full w-full"
      >
        <ambientLight intensity={1.0} color={palette.text} />
        <directionalLight position={[4, 5, 6]} intensity={1.8} color={palette.accent} />
        {!isMobileViewport && (
          <pointLight position={[-4, -3, 4]} intensity={1.1} color={palette.secondary} />
        )}

        <AmbientParticles
          color={palette.accent}
          count={isMobileViewport ? 22 : 75}
          prefersReducedMotion={prefersReducedMotion}
        />

        <Suspense fallback={null}>
          <OriginalLogoMedallion
            palette={palette}
            isMobileViewport={isMobileViewport}
            prefersReducedMotion={prefersReducedMotion}
          />
        </Suspense>
      </Canvas>
    </SceneErrorBoundary>
  );
};

export default TvaScene;
