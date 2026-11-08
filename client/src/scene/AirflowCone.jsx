import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { getAirflowConeGeometry } from '../utils/airflowThrow';

/**
 * AirflowCone renders the analytical airflow distribution:
 * - Supply / Circulation Fan: Forward expanding jet cone (ASHRAE free jet model)
 * - Wall Exhaust Fan: Inward converging capture envelope drawing room air into the wall aperture (DallaValle suction model)
 * 
 * Rules of Hooks: All hooks (useRef, useFrame) are called UNCONDITIONALLY at the top.
 */
export default function AirflowCone({ fan, dimensions }) {
  const ringsGroupRef = useRef();

  const isRunning = fan?.status === 'running';
  const coneParams = getAirflowConeGeometry(fan, dimensions);

  // Hook called unconditionally (Fixes Issue 2)
  useFrame(({ clock }) => {
    if (ringsGroupRef.current && isRunning && coneParams) {
      const { coneLengthM, isExhaust } = coneParams;
      const t = clock.getElapsedTime() * 1.5;
      const progress = (t % 1);

      if (isExhaust) {
        // Animate inward suction flow towards the wall exhaust aperture
        ringsGroupRef.current.position.z = (1 - progress) * (coneLengthM * 0.3);
      } else {
        // Animate forward jet flow away from fan face
        ringsGroupRef.current.position.z = progress * (coneLengthM * 0.25);
      }
    }
  });

  // Safe early exit AFTER hooks have been declared
  if (!isRunning || !coneParams) return null;

  const {
    isExhaust,
    coneLengthM,
    initialRadius,
    finalRadius,
    dischargeVelocityMs,
    theoreticalThrowM,
    roomBoundaryClippedM,
    isClippedByBoundary,
    boundaryNote,
    evidenceBadge
  } = coneParams;

  return (
    <group position={[0, 0, 0.15]}>
      {/* 1. Aerodynamic Flow Envelope Mesh */}
      <mesh
        position={[0, 0, coneLengthM / 2]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        {/* cylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded) */}
        <cylinderGeometry
          args={
            isExhaust
              ? [initialRadius, finalRadius, coneLengthM, 24, 1, true] // Converges into wall aperture
              : [finalRadius, initialRadius, coneLengthM, 24, 1, true] // Expands into the room
          }
        />
        <meshStandardMaterial
          color={isExhaust ? '#38bdf8' : '#0284c7'}
          emissive={isExhaust ? '#0369a1' : '#0284c7'}
          emissiveIntensity={0.25}
          transparent={true}
          opacity={isExhaust ? 0.28 : 0.22}
          side={THREE.DoubleSide}
          depthWrite={false}
          roughness={0.2}
        />
      </mesh>

      {/* 2. Dynamic Velocity Decay Rings (inward for exhaust, outward for supply) */}
      <group ref={ringsGroupRef}>
        {[0.3, 0.6, 0.85].map((factor, idx) => {
          const zDist = coneLengthM * factor;
          const r = isExhaust
            ? initialRadius + (finalRadius - initialRadius) * factor
            : initialRadius + zDist * 0.1944;

          return (
            <mesh key={idx} position={[0, 0, zDist]}>
              <ringGeometry args={[Math.max(0.05, r - 0.03), r, 24]} />
              <meshBasicMaterial
                color={isExhaust ? '#7dd3fc' : '#38bdf8'}
                transparent={true}
                opacity={0.4}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          );
        })}
      </group>

      {/* 3. Outer Capture / Terminal Ring */}
      <mesh position={[0, 0, coneLengthM]}>
        <ringGeometry args={[Math.max(0.05, finalRadius - 0.04), finalRadius, 24]} />
        <meshBasicMaterial
          color={isExhaust ? '#38bdf8' : '#10b981'}
          transparent={true}
          opacity={0.65}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* 4. Floating Engineering Telemetry Badge */}
      <Html position={[0, finalRadius * 0.75, coneLengthM * 0.65]} center distanceFactor={22} pointerEvents="none">
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.15rem',
          padding: '0.25rem 0.55rem',
          borderRadius: '4px',
          backgroundColor: 'rgba(12, 18, 32, 0.94)',
          border: `1px solid ${isExhaust ? '#38bdf8' : '#10b981'}`,
          color: '#f8fafc',
          fontSize: '10px',
          fontFamily: 'monospace',
          whiteSpace: 'nowrap',
          boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
          userSelect: 'none'
        }}>
          <div style={{ color: isExhaust ? '#38bdf8' : '#34d399', fontWeight: 700 }}>
            {isExhaust
              ? `Exhaust Inflow: ${coneLengthM}m capture zone`
              : `Airflow Reach: ${roomBoundaryClippedM}m (${dischargeVelocityMs} → 0.5 m/s)`}
          </div>
          <div style={{ fontSize: '8px', color: '#94a3b8' }}>
            {isExhaust
              ? '[Calculated: DallaValle Suction Model]'
              : `Physical Throw: ${theoreticalThrowM}m • ${boundaryNote}`}
          </div>
        </div>
      </Html>
    </group>
  );
}
