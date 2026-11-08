import React, { useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { getOpeningBounds } from '../utils/coordinateTransforms';
import { WALL_THICKNESS } from '../utils/factoryGeometry';

/**
 * Renders 3D architectural elements inside wall opening gaps:
 * - Exhaust dampers and louvers with steel frames and slats
 * - Fresh air intake louvers
 * - Industrial personnel doors
 */
export default function OpeningsLayer() {
  const factoryData = useAppStore((state) => state.factoryData);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  const openings = factoryData?.openings || [];
  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };

  return (
    <group name="factory_openings_layer">
      {openings.map((op) => (
        <OpeningItem
          key={op.id}
          opening={op}
          dimensions={dimensions}
          isSelected={selectedObject?.id === op.id}
          onSelect={() => setSelectedObject({
            ...op,
            objectCategory: 'Opening / Ventilation Aperture',
            coordinates: `(${op.x_m}m, ${op.y_m}m, ${op.z_m}m)`,
            specs: {
              'Wall Location': op.wall.toUpperCase(),
              'Aperture Dimensions': `${op.width_m}m (W) × ${op.height_m}m (H)`,
              'Effective Area': `${op.effective_area_m2 ?? (op.width_m * op.height_m * 0.7).toFixed(2)} m²`,
              'Discharge Coeff (Cd)': op.discharge_coefficient ?? 0.60
            }
          })}
        />
      ))}
    </group>
  );
}

function OpeningItem({ opening, dimensions, isSelected, onSelect }) {
  const [hovered, setHovered] = useState(false);
  const bounds = getOpeningBounds(opening, dimensions);
  if (!bounds) return null;

  const { center, size, isNorthSouth } = bounds;
  const [width, height] = size;
  const depth = WALL_THICKNESS + 0.05; // slightly proud of wall face

  const isDoor = opening.type === 'door';
  const frameThickness = 0.08;

  // Frame outer dimensions
  const frameSize = isNorthSouth
    ? [width, height, depth]
    : [depth, height, width];

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  const activeColor = isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : (isDoor ? '#94a3b8' : '#0284c7'));

  return (
    <group
      position={center}
      onClick={handleClick}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
    >
      {/* Outer Opening Frame */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={frameSize} />
        <meshStandardMaterial
          color={activeColor}
          metalness={0.6}
          roughness={0.3}
          wireframe={false}
        />
      </mesh>

      {/* Interior Louver Slats or Door Panel */}
      {isDoor ? (
        // Door leaf (recessed slightly)
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={isNorthSouth ? [width - 0.1, height - 0.05, 0.06] : [0.06, height - 0.05, width - 0.1]} />
          <meshStandardMaterial color={isSelected ? '#7dd3fc' : '#334155'} metalness={0.5} roughness={0.4} />
        </mesh>
      ) : (
        // Louver horizontal slats
        <group>
          {[-0.35, -0.15, 0.05, 0.25].map((yOffsetFactor, idx) => (
            <mesh
              key={idx}
              position={[0, height * yOffsetFactor, 0]}
              rotation={isNorthSouth ? [Math.PI / 6, 0, 0] : [0, 0, Math.PI / 6]}
            >
              <boxGeometry args={isNorthSouth ? [width - 0.15, 0.08, 0.12] : [0.12, 0.08, width - 0.15]} />
              <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

