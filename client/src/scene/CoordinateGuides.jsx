import React, { useMemo } from 'react';
import { Line, Edges } from '@react-three/drei';
import { useAppStore } from '../store/useAppStore';

/**
 * CoordinateGuides renders the project standard right-handed Cartesian coordinate system:
 * - Origin: North-West floor corner at ground level (X=0, Y=0, Z=0)
 * - +X axis: East (Red)
 * - +Y axis: Up (Green)
 * - +Z axis: South (Blue)
 * - Clean zone envelope boundary (using Edges, zero diagonal clutter)
 */
export default function CoordinateGuides() {
  const showAxes = useAppStore((state) => state.showAxes);
  const factoryData = useAppStore((state) => state.factoryData);

  if (!showAxes) return null;

  const { length_m: L = 24, width_m: W = 14, height_m: H = 6.5 } = factoryData?.dimensions || {};
  const arrowLength = 5.0;

  return (
    <group name="coordinate_system_guides">
      {/* 1. Primary Coordinate Arrows at NW Origin (0,0,0) */}
      <group position={[0, 0.05, 0]}>
        {/* +X East (Red) */}
        <Line
          points={[[0, 0, 0], [arrowLength, 0, 0]]}
          color="#ef4444"
          lineWidth={4}
        />
        <mesh position={[arrowLength, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.15, 0.4, 16]} />
          <meshBasicMaterial color="#ef4444" />
        </mesh>

        {/* +Y Up (Green) */}
        <Line
          points={[[0, 0, 0], [0, arrowLength, 0]]}
          color="#22c55e"
          lineWidth={4}
        />
        <mesh position={[0, arrowLength, 0]}>
          <coneGeometry args={[0.15, 0.4, 16]} />
          <meshBasicMaterial color="#22c55e" />
        </mesh>

        {/* +Z South (Blue) */}
        <Line
          points={[[0, 0, 0], [0, 0, arrowLength]]}
          color="#3b82f6"
          lineWidth={4}
        />
        <mesh position={[0, 0, arrowLength]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.15, 0.4, 16]} />
          <meshBasicMaterial color="#3b82f6" />
        </mesh>

        {/* NW Origin Marker Sphere */}
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.16, 16, 16]} />
          <meshStandardMaterial color="#f8fafc" emissive="#38bdf8" emissiveIntensity={0.5} />
        </mesh>
      </group>

      {/* 2. Full Physical Zone Envelope [24m x 6.5m x 14m] using clean Edges (Zero diagonals) */}
      <mesh position={[L / 2, H / 2, W / 2]}>
        <boxGeometry args={[L, H, W]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        <Edges color="#0284c7" threshold={15} opacity={0.3} transparent />
      </mesh>
    </group>
  );
}
