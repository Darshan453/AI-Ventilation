import React, { useState } from 'react';
import { Line, Edges, Html } from '@react-three/drei';
import { useAppStore } from '../store/useAppStore';
import { getWorkstationPosition } from '../utils/coordinateTransforms';

/**
 * WorkstationLayer renders operator work stations:
 * - CNC Operator Workstation
 * - Furnace Staging & Loading Bay
 * - Uses clean rectangular Line borders (zero diagonal clutter)
 */
export default function WorkstationLayer() {
  const factoryData = useAppStore((state) => state.factoryData);
  const showWorkstations = useAppStore((state) => state.showWorkstations);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  if (!showWorkstations) return null;

  const workstations = factoryData?.worker_stations || [];

  return (
    <group name="factory_workstations_layer">
      {workstations.map((station) => {
        const isSelected = selectedObject?.id === station.id;
        const position = getWorkstationPosition(station);

        return (
          <WorkstationItem
            key={station.id}
            station={station}
            position={position}
            isSelected={isSelected}
            onSelect={() => setSelectedObject({
              ...station,
              objectCategory: 'Operator Workstation',
              coordinates: `(${station.x_m}m, ${station.y_m || 0}m, ${station.z_m}m)`,
              specs: {
                'Workstation Name': station.name,
                'Shift Occupancy': station.shift_occupancy.toUpperCase(),
                'Target Air Comfort': 'Air Velocity ≥ 0.3 m/s, Temp ≤ 30°C',
                'Exposure Priority': station.shift_occupancy === 'continuous' ? 'HIGH (Continuous Shift)' : 'Medium (Intermittent)'
              }
            })}
          />
        );
      })}
    </group>
  );
}

function WorkstationItem({ station, position, isSelected, onSelect }) {
  const [hovered, setHovered] = useState(false);
  const [x, y, z] = position;

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  const highlightColor = isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : '#f59e0b');

  // Clean rectangular boundary on floor (Zero diagonals)
  const size = 1.4;
  const half = size / 2;
  const floorBorderPoints = [
    [-half, 0.015, -half],
    [half, 0.015, -half],
    [half, 0.015, half],
    [-half, 0.015, half],
    [-half, 0.015, -half],
  ];

  return (
    <group
      position={[x, 0.01, z]}
      onClick={handleClick}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
    >
      {/* 1. Floor Ergonomic Standing Mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial
          color={isSelected ? '#0369a1' : '#1e293b'}
          roughness={0.8}
          metalness={0.1}
        />
      </mesh>

      {/* 2. Crisp Rectangular Perimeter Border (Zero diagonal lines) */}
      <Line
        points={floorBorderPoints}
        color={highlightColor}
        lineWidth={3}
      />

      {/* 3. Workstation Compact Console / Desk Stand */}
      <mesh position={[0, 0.5, -0.4]} castShadow>
        <boxGeometry args={[0.8, 1.0, 0.3]} />
        <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.3} />
        <Edges color="#64748b" threshold={15} />
      </mesh>

      {/* 4. Display Screen on Console */}
      <mesh position={[0, 0.85, -0.24]} rotation={[-Math.PI / 8, 0, 0]}>
        <boxGeometry args={[0.5, 0.3, 0.04]} />
        <meshBasicMaterial color={isSelected ? '#38bdf8' : '#0284c7'} />
      </mesh>

      {/* 5. Floating Workstation Label */}
      <Html position={[0, 1.4, 0]} center distanceFactor={22} pointerEvents="none">
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.15rem 0.45rem',
          borderRadius: '4px',
          backgroundColor: 'rgba(15, 23, 42, 0.88)',
          border: `1px solid ${isSelected ? '#38bdf8' : '#f59e0b'}`,
          color: '#f8fafc',
          fontSize: '10px',
          fontWeight: 600,
          whiteSpace: 'nowrap',
          userSelect: 'none'
        }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#f59e0b' }} />
          <span>{station.name.replace('Workstation', 'Station')}</span>
        </div>
      </Html>
    </group>
  );
}
