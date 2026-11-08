import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { getAirflowConeGeometry } from '../utils/airflowThrow';

/**
 * AirflowCone renders the analytical jet throw cone based on ASHRAE free jet formulas:
 * - v(x) = v0 * (K * d0) / x
 * - Cone expansion rate: tan(11°) ≈ 0.194
 * - Strictly badged: [Calculated: Geometric Jet Throw Cone (ASHRAE Free Jet) - Not CFD]
 */
export default function AirflowCone({ fan, dimensions }) {
  const ringsGroupRef = useRef();

  if (!fan || fan.status !== 'running') return null;

  const coneParams = getAirflowConeGeometry(fan, dimensions);
  if (!coneParams) return null;

  const { visualThrowLength, initialRadius, finalRadius, dischargeVelocityMs, calculatedThrowDistanceM, evidenceBadge } = coneParams;

  // Subtle pulsing flow animation
  useFrame(({ clock }) => {
    if (ringsGroupRef.current) {
      const t = clock.getElapsedTime() * 1.5;
      ringsGroupRef.current.position.z = (t % 1) * (visualThrowLength * 0.25);
    }
  });

  return (
    <group position={[0, 0, 0.2]}>
      {/* 1. Translucent Aerodynamic Airflow Cone Envelope */}
      <mesh
        position={[0, 0, visualThrowLength / 2]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        {/* cylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded) */}
        <cylinderGeometry
          args={[finalRadius, initialRadius, visualThrowLength, 24, 1, true]}
        />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#0284c7"
          emissiveIntensity={0.25}
          transparent={true}
          opacity={0.22}
          side={THREE.DoubleSide}
          depthWrite={false}
          roughness={0.2}
        />
      </mesh>

      {/* 2. Concentric Velocity Decay Rings along Jet Path */}
      <group ref={ringsGroupRef}>
        {[0.25, 0.5, 0.75].map((factor, idx) => {
          const zDist = visualThrowLength * factor;
          const r = initialRadius + zDist * 0.1944;
          return (
            <mesh key={idx} position={[0, 0, zDist]}>
              <ringGeometry args={[r - 0.03, r, 24]} />
              <meshBasicMaterial
                color="#7dd3fc"
                transparent={true}
                opacity={0.35}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          );
        })}
      </group>

      {/* 3. Terminal Velocity Ring (0.5 m/s threshold reach) */}
      <mesh position={[0, 0, visualThrowLength]}>
        <ringGeometry args={[finalRadius - 0.04, finalRadius, 24]} />
        <meshBasicMaterial
          color="#38bdf8"
          transparent={true}
          opacity={0.6}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* 4. Floating Analytical Throw Label */}
      <Html position={[0, finalRadius * 0.7, visualThrowLength * 0.65]} center distanceFactor={22} pointerEvents="none">
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.15rem',
          padding: '0.2rem 0.5rem',
          borderRadius: '4px',
          backgroundColor: 'rgba(12, 18, 32, 0.92)',
          border: '1px solid #0284c7',
          color: '#f8fafc',
          fontSize: '10px',
          fontFamily: 'monospace',
          whiteSpace: 'nowrap',
          boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
          userSelect: 'none'
        }}>
          <div style={{ color: '#38bdf8', fontWeight: 700 }}>
            Airflow Reach: {visualThrowLength}m ({dischargeVelocityMs} → 0.5 m/s)
          </div>
          <div style={{ fontSize: '8px', color: '#94a3b8' }}>
            [Calculated: ASHRAE Jet Model]
          </div>
        </div>
      </Html>
    </group>
  );
}

