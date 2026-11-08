import React from 'react';
import { Edges, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useAppStore } from '../store/useAppStore';

/**
 * GhostBaselineFans renders translucent ghost representations of baseline fans
 * when viewing a modified scenario, allowing visual comparison of fan relocation.
 */
export default function GhostBaselineFans() {
  const activeScenario = useAppStore((state) => state.activeScenario);
  const showGhostBaseline = useAppStore((state) => state.showGhostBaseline);
  const baselineData = useAppStore((state) => state.baselineData);
  const factoryData = useAppStore((state) => state.factoryData);

  if (!showGhostBaseline || activeScenario === 'baseline') {
    return null;
  }

  const baseFans = baselineData?.fans || [];
  const activeFans = factoryData?.fans || [];

  // Find fans that have moved or rotated compared to baseline
  const alteredFans = baseFans.map((baseFan) => {
    const activeFan = activeFans.find((f) => f.id === baseFan.id);
    if (!activeFan) return null;

    const dx = activeFan.x_m - baseFan.x_m;
    const dy = activeFan.y_m - baseFan.y_m;
    const dz = activeFan.z_m - baseFan.z_m;
    const distMoved = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const dYaw = Math.abs(activeFan.rotation_deg_y - baseFan.rotation_deg_y);
    const dPitch = Math.abs(activeFan.tilt_deg_x - baseFan.tilt_deg_x);

    const isMoved = distMoved > 0.05;
    const isRotated = dYaw > 0.5 || dPitch > 0.5;
    const isStatusChanged = activeFan.status !== baseFan.status;

    if (!isMoved && !isRotated && !isStatusChanged) return null;

    return {
      baseFan,
      activeFan,
      distMoved,
      isMoved,
      isRotated,
      isStatusChanged
    };
  }).filter(Boolean);

  if (alteredFans.length === 0) return null;

  return (
    <group name="ghost_baseline_fans_layer">
      {alteredFans.map(({ baseFan, activeFan, distMoved, isMoved }) => {
        const isWallExhaust = baseFan.type === 'wall_exhaust';
        const diameter = baseFan.diameter_m || (isWallExhaust ? 1.2 : 0.8);
        const radius = diameter / 2;

        const yawRad = ((baseFan.rotation_deg_y || 0) * Math.PI) / 180;
        const pitchRad = ((baseFan.tilt_deg_x || 0) * Math.PI) / 180;

        return (
          <group key={`ghost-${baseFan.id}`}>
            {/* 1. Displacement line on floor if moved */}
            {isMoved && (
              <group>
                <Line
                  points={[
                    [baseFan.x_m, 0.04, baseFan.z_m],
                    [activeFan.x_m, 0.04, activeFan.z_m]
                  ]}
                  color="#38bdf8"
                  lineWidth={1.5}
                  dashed
                  dashScale={3}
                  dashSize={0.3}
                  gapSize={0.15}
                />
                {/* Distance badge at midpoint */}
                <Html
                  position={[
                    (baseFan.x_m + activeFan.x_m) / 2,
                    0.2,
                    (baseFan.z_m + activeFan.z_m) / 2
                  ]}
                  center
                  distanceFactor={18}
                >
                  <div style={{
                    backgroundColor: '#0c1220ee',
                    border: '1px dashed #38bdf8',
                    color: '#38bdf8',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    fontSize: '10px',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                    userSelect: 'none'
                  }}>
                    Δ {distMoved.toFixed(2)}m
                  </div>
                </Html>
              </group>
            )}

            {/* 2. Ghost Fan Geometry */}
            {isWallExhaust ? (
              // Ghost Wall Fan
              <group position={[baseFan.x_m, baseFan.y_m, baseFan.z_m]}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[radius, radius, 0.2, 24]} />
                  <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.3} />
                </mesh>
              </group>
            ) : (
              // Ghost Pedestal Fan
              <group position={[baseFan.x_m, 0, baseFan.z_m]}>
                {/* Ghost Base plate */}
                <mesh position={[0, 0.02, 0]}>
                  <cylinderGeometry args={[0.35, 0.38, 0.04, 20]} />
                  <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.3} />
                </mesh>

                {/* Ghost Column */}
                <mesh position={[0, baseFan.y_m / 2, 0]}>
                  <cylinderGeometry args={[0.03, 0.03, baseFan.y_m, 12]} />
                  <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.25} />
                </mesh>

                {/* Ghost Head at Y = baseFan.y_m with original yaw & pitch */}
                <group position={[0, baseFan.y_m, 0]} rotation={[pitchRad, yawRad, 0]}>
                  <mesh rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[radius, radius, 0.16, 20]} />
                    <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.35} />
                  </mesh>
                  {/* Subtle ghost aim arrow */}
                  <mesh position={[0, 0, radius + 0.3]} rotation={[Math.PI / 2, 0, 0]}>
                    <coneGeometry args={[0.1, 0.3, 12]} />
                    <meshBasicMaterial color="#38bdf8" transparent opacity={0.4} />
                  </mesh>
                </group>

                {/* Baseline Label */}
                <Html position={[0, baseFan.y_m + radius + 0.35, 0]} center distanceFactor={16}>
                  <div style={{
                    backgroundColor: '#0c1220cc',
                    border: '1px solid #38bdf866',
                    color: '#94a3b8',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    fontSize: '9px',
                    fontWeight: 500,
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                    userSelect: 'none'
                  }}>
                    Baseline: {baseFan.name}
                  </div>
                </Html>
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}

