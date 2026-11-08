import React, { useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, Line } from '@react-three/drei';
import { useAppStore } from '../store/useAppStore';

/**
 * 1m³ Calibration & Origin Test Cube sitting on the ground (Y = 0.5)
 */
function OriginTestCube() {
  const [hovered, setHovered] = useState(false);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  const isSelected = selectedObject?.id === 'origin_calibration_cube';

  const handleClick = (e) => {
    e.stopPropagation();
    setSelectedObject({
      id: 'origin_calibration_cube',
      name: 'Origin Calibration Cube (1m³)',
      type: 'Calibration Reference',
      x: 0,
      y: 0.5,
      z: 0,
      dimensions: '1.0m × 1.0m × 1.0m',
      material: 'Aluminum Structural Extrusion',
      status: 'Active Anchor'
    });
  };

  return (
    <mesh
      position={[0, 0.5, 0]}
      onClick={handleClick}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        color={isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : '#2563eb')}
        metalness={0.4}
        roughness={0.3}
        wireframe={false}
      />
    </mesh>
  );
}

/**
 * Coordinate Reference Arrows adhering strictly to:
 * +X East (Red), +Y Up (Green), +Z South (Blue)
 */
function CoordinateAxesGuide() {
  const axisLength = 4;

  return (
    <group position={[0, 0.05, 0]}>
      {/* +X Axis (East) - Red */}
      <Line
        points={[[0, 0, 0], [axisLength, 0, 0]]}
        color="#ef4444"
        lineWidth={3}
      />
      {/* +Y Axis (Up) - Green */}
      <Line
        points={[[0, 0, 0], [0, axisLength, 0]]}
        color="#22c55e"
        lineWidth={3}
      />
      {/* +Z Axis (South) - Blue */}
      <Line
        points={[[0, 0, 0], [0, 0, axisLength]]}
        color="#3b82f6"
        lineWidth={3}
      />
    </group>
  );
}

/**
 * Subtly indicates the 24m × 14m × 6.5m factory envelope boundary on the floor
 */
function FactoryFloorBoundary() {
  const length = 24; // +X East
  const width = 14;  // +Z South

  // Floor rectangle outline from (0,0,0) to (24, 0, 14)
  const floorPoints = [
    [0, 0.02, 0],
    [length, 0.02, 0],
    [length, 0.02, width],
    [0, 0.02, width],
    [0, 0.02, 0],
  ];

  return (
    <group>
      {/* Zone footprint boundary */}
      <Line
        points={floorPoints}
        color="#0284c7"
        lineWidth={2}
      />
      {/* Low-contrast floor plane */}
      <mesh position={[length / 2, 0, width / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[length, width]} />
        <meshStandardMaterial color="#0f172a" roughness={0.8} metalness={0.2} />
      </mesh>
    </group>
  );
}

export default function ViewportCanvas() {
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  return (
    <div
      style={{
        flex: 1,
        position: 'relative',
        backgroundColor: '#070b14',
        overflow: 'hidden'
      }}
      onClick={() => setSelectedObject(null)}
    >
      <Canvas
        camera={{ position: [20, 16, 26], fov: 45, near: 0.1, far: 1000 }}
        shadows
        style={{ width: '100%', height: '100%' }}
      >
        <color attach="background" args={['#070b14']} />
        
        {/* Lights */}
        <ambientLight intensity={0.65} />
        <directionalLight
          position={[25, 30, 20]}
          intensity={1.2}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />
        <directionalLight position={[-10, 15, -10]} intensity={0.3} />

        {/* Orbit Controls */}
        <OrbitControls
          makeDefault
          target={[12, 2, 7]} // Look towards center of Pilot Zone
          maxPolarAngle={Math.PI / 2.05} // Prevent going below ground level
          minDistance={3}
          maxDistance={100}
          enableDamping
          dampingFactor={0.05}
        />

        {/* Infinite Grid centered around factory floor */}
        <Grid
          position={[12, 0, 7]}
          args={[60, 60]}
          cellSize={1}
          cellThickness={0.6}
          cellColor="#1e293b"
          sectionSize={5}
          sectionThickness={1.2}
          sectionColor="#334155"
          fadeDistance={70}
          fadeStrength={1}
        />

        {/* Factory Floor Footprint */}
        <FactoryFloorBoundary />

        {/* Coordinate Reference Arrows (+X East, +Y Up, +Z South) */}
        <CoordinateAxesGuide />

        {/* Origin Calibration Test Cube at (0, 0.5, 0) */}
        <OriginTestCube />
      </Canvas>

      {/* Viewport Inset Overlay: Coordinate Compass & Legend */}
      <div style={{
        position: 'absolute',
        bottom: '1rem',
        left: '1rem',
        backgroundColor: 'rgba(12, 18, 32, 0.85)',
        backdropFilter: 'blur(8px)',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.6rem 0.85rem',
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.3rem',
        fontSize: '0.68rem',
        color: '#94a3b8'
      }}>
        <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.72rem' }}>
          3D Viewport Reference
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <span style={{ color: '#ef4444', fontWeight: 700 }}>■ +X East (24m)</span>
          <span style={{ color: '#22c55e', fontWeight: 700 }}>■ +Y Up (6.5m)</span>
          <span style={{ color: '#3b82f6', fontWeight: 700 }}>■ +Z South (14m)</span>
        </div>
        <div style={{ fontSize: '0.62rem', color: '#64748b' }}>
          Origin at NW corner (0,0,0) • Test Cube: [0, 0.5, 0]
        </div>
      </div>
    </div>
  );
}

