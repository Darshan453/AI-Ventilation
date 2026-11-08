import React from 'react';
import { Line } from '@react-three/drei';
import { useAppStore } from '../store/useAppStore';

/**
 * CoordinateGuides renders the project standard right-handed Cartesian coordinate system:
 * - Origin: North-West floor corner at ground level (X=0, Y=0, Z=0)
 * - +X axis: East (Red)
 * - +Y axis: Up (Green)
 * - +Z axis: South (Blue)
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
        {/* +X Arrow Head */}
        <mesh position={[arrowLength, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.15, 0.4, 12]} />
          <meshBasicMaterial color="#ef4444" />
        </mesh>

        {/* +Y Up (Green) */}
        <Line
          points={[[0, 0, 0], [0, arrowLength, 0]]}
          color="#22c55e"
          lineWidth={4}
        />
        {/* +Y Arrow Head */}
        <mesh position={[0, arrowLength, 0]}>
          <coneGeometry args={[0.15, 0.4, 12]} />
          <meshBasicMaterial color="#22c55e" />
        </mesh>

        {/* +Z South (Blue) */}
        <Line
          points={[[0, 0, 0], [0, 0, arrowLength]]}
          color="#3b82f6"
          lineWidth={4}
        />
        {/* +Z Arrow Head */}
        <mesh position={[0, 0, arrowLength]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.15, 0.4, 12]} />
          <meshBasicMaterial color="#3b82f6" />
        </mesh>

        {/* NW Origin Marker Sphere */}
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.15, 16, 16]} />
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
      </group>

      {/* 2. Full Physical Zone Envelope Wireframe [24m x 6.5m x 14m] */}
      <group position={[L / 2, H / 2, W / 2]}>
        <mesh>
          <boxGeometry args={[L, H, W]} />
          <meshBasicMaterial color="#0284c7" wireframe={true} transparent opacity={0.15} />
        </mesh>
      </group>
    </group>
  );
}

