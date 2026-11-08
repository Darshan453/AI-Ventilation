import React, { useState } from 'react';
import { Line, Edges, Html } from '@react-three/drei';
import { useAppStore } from '../store/useAppStore';
import { getEquipmentCenter } from '../utils/coordinateTransforms';

/**
 * EquipmentLayer renders industrial machinery:
 * - Heat Treatment Tempering Furnace with refractory body, glowing hearth, and exhaust flue
 * - 5-Axis CNC Milling Center with two-tone styling, illuminated safety glass, and operator pendant
 * - Zero diagonal triangulation lines; uses clean Edges and Line perimeters
 */
export default function EquipmentLayer() {
  const factoryData = useAppStore((state) => state.factoryData);
  const showEquipment = useAppStore((state) => state.showEquipment);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  if (!showEquipment) return null;

  const equipment = factoryData?.equipment || [];

  return (
    <group name="factory_equipment_layer">
      {equipment.map((eq) => {
        const isSelected = selectedObject?.id === eq.id;
        const center = getEquipmentCenter(eq);

        return (
          <EquipmentItem
            key={eq.id}
            equipment={eq}
            center={center}
            isSelected={isSelected}
            onSelect={() => setSelectedObject({
              ...eq,
              objectCategory: 'Industrial Machinery',
              coordinates: `(${eq.x_m}m, ${eq.y_m}m, ${eq.z_m}m)`,
              specs: {
                'Category': eq.category.toUpperCase().replace('_', ' '),
                'Footprint (L × W × H)': `${eq.length_m}m × ${eq.width_m}m × ${eq.height_m}m`,
                'Sensible Heat Emission': `${eq.sensible_heat_emission_kw} kW`,
                'Surface Temperature': `${eq.surface_temperature_c} °C`,
                'Thermal Classification': eq.sensible_heat_emission_kw > 20 ? 'HIGH HEAT SOURCE (Primary Hotspot)' : 'Moderate Heat Source'
              }
            })}
          />
        );
      })}
    </group>
  );
}

function EquipmentItem({ equipment, center, isSelected, onSelect }) {
  const [hovered, setHovered] = useState(false);
  const { length_m: L, height_m: H, width_m: W, category, name } = equipment;

  const isFurnace = category === 'furnace';

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  // Clean rectangular perimeter on the floor around the equipment base (Zero diagonals)
  const margin = 0.4;
  const floorRectPoints = [
    [-L / 2 - margin, -H / 2 + 0.015, -W / 2 - margin],
    [L / 2 + margin, -H / 2 + 0.015, -W / 2 - margin],
    [L / 2 + margin, -H / 2 + 0.015, W / 2 + margin],
    [-L / 2 - margin, -H / 2 + 0.015, W / 2 + margin],
    [-L / 2 - margin, -H / 2 + 0.015, -W / 2 - margin],
  ];

  const bodyColor = isFurnace ? '#374151' : '#1e293b';

  return (
    <group
      position={center}
      onClick={handleClick}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
    >
      {/* 1. Main Machine Chassis / Enclosure */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[L, H, W]} />
        <meshStandardMaterial
          color={bodyColor}
          metalness={0.45}
          roughness={0.35}
        />
        {/* Crisp orthogonal edges without diagonals */}
        <Edges
          color={isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : '#64748b')}
          threshold={15}
        />
      </mesh>

      {/* Selected/Hovered Highlight Outer Frame */}
      {isSelected && (
        <mesh>
          <boxGeometry args={[L + 0.08, H + 0.08, W + 0.08]} />
          <meshBasicMaterial color="#38bdf8" wireframe={false} transparent opacity={0.15} />
          <Edges color="#38bdf8" threshold={15} />
        </mesh>
      )}

      {/* Safety Boundary Perimeter Line on Floor (Zero diagonals) */}
      <Line
        points={floorRectPoints}
        color={isSelected ? '#38bdf8' : (isFurnace ? '#f59e0b' : '#0284c7')}
        lineWidth={3}
      />

      {/* 2. Furnace Specific Details (Exhaust Stack, Heated Hearth, Temperature Tag) */}
      {isFurnace ? (
        <group>
          {/* Top Exhaust Hood / Flue Duct */}
          <mesh position={[0, H / 2 + 0.65, 0]} castShadow>
            <cylinderGeometry args={[0.5, 0.7, 1.3, 20]} />
            <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.25} />
            <Edges color="#94a3b8" threshold={20} />
          </mesh>

          {/* Flue Rain Collar */}
          <mesh position={[0, H / 2 + 1.25, 0]}>
            <cylinderGeometry args={[0.65, 0.65, 0.1, 20]} />
            <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.2} />
          </mesh>

          {/* Thermal Radiant Glow Hearth Window (Representing 68°C surface emission) */}
          <mesh position={[0, 0, W / 2 + 0.025]}>
            <planeGeometry args={[L * 0.65, H * 0.4]} />
            <meshStandardMaterial
              color="#ea580c"
              emissive="#ea580c"
              emissiveIntensity={0.85}
              roughness={0.3}
            />
          </mesh>

          {/* Furnace Inspection Hatch Frame */}
          <mesh position={[0, 0, W / 2 + 0.02]}>
            <planeGeometry args={[L * 0.72, H * 0.46]} />
            <meshStandardMaterial color="#1f2937" metalness={0.8} roughness={0.2} />
          </mesh>

          {/* Floating Identification Tag */}
          <Html position={[0, H / 2 + 1.6, 0]} center distanceFactor={22} pointerEvents="none">
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.2rem 0.5rem',
              borderRadius: '4px',
              backgroundColor: 'rgba(15, 23, 42, 0.9)',
              border: `1px solid ${isSelected ? '#38bdf8' : '#d97706'}`,
              color: '#f8fafc',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
              userSelect: 'none'
            }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#ea580c' }} />
              <span>Furnace (68°C • 28.5 kW)</span>
            </div>
          </Html>
        </group>
      ) : (
        /* 3. CNC Milling Machine Specific Details */
        <group>
          {/* Main Enclosure Accent Band (Industrial Cyan/Blue) */}
          <mesh position={[0, H * 0.35, 0]}>
            <boxGeometry args={[L + 0.02, 0.35, W + 0.02]} />
            <meshStandardMaterial color="#0284c7" metalness={0.6} roughness={0.3} />
          </mesh>

          {/* Large Front Operator Safety Viewing Window */}
          <mesh position={[0, H * 0.05, W / 2 + 0.025]}>
            <planeGeometry args={[L * 0.55, H * 0.5]} />
            <meshStandardMaterial
              color="#38bdf8"
              roughness={0.1}
              metalness={0.8}
              transparent
              opacity={0.7}
            />
          </mesh>

          {/* Window Frame */}
          <mesh position={[0, H * 0.05, W / 2 + 0.015]}>
            <planeGeometry args={[L * 0.6, H * 0.55]} />
            <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
          </mesh>

          {/* Internal Work Envelope Illumination (visible through safety glass) */}
          <mesh position={[0, H * 0.05, W * 0.1]}>
            <boxGeometry args={[L * 0.4, H * 0.35, W * 0.4]} />
            <meshStandardMaterial
              color="#e2e8f0"
              emissive="#38bdf8"
              emissiveIntensity={0.3}
              roughness={0.4}
            />
          </mesh>

          {/* CNC Spindle Upper Housing Tower */}
          <mesh position={[0, H / 2 + 0.3, 0]} castShadow>
            <boxGeometry args={[L * 0.45, 0.6, W * 0.5]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
            <Edges color="#64748b" threshold={15} />
          </mesh>

          {/* Operator Pendant Console on Articulated Arm */}
          <group position={[L / 2 + 0.3, H * 0.15, W * 0.25]}>
            {/* Swing Arm */}
            <mesh position={[-0.15, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.04, 0.04, 0.3, 12]} />
              <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.2} />
            </mesh>
            {/* Terminal Screen & Keyboard */}
            <mesh castShadow>
              <boxGeometry args={[0.25, 0.45, 0.35]} />
              <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.3} />
            </mesh>
            <mesh position={[0.13, 0.05, 0]}>
              <planeGeometry args={[0.02, 0.25]} />
              <meshBasicMaterial color="#38bdf8" />
            </mesh>
          </group>

          {/* Machine Status Beacon Light (Green = Operating) */}
          <group position={[-L / 2 + 0.25, H / 2 + 0.3, -W / 2 + 0.25]}>
            <mesh>
              <cylinderGeometry args={[0.02, 0.02, 0.4, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.8} />
            </mesh>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.06, 0.06, 0.12, 16]} />
              <meshBasicMaterial color="#22c55e" />
            </mesh>
          </group>

          {/* Floating Identification Tag */}
          <Html position={[0, H / 2 + 1.2, 0]} center distanceFactor={22} pointerEvents="none">
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.2rem 0.5rem',
              borderRadius: '4px',
              backgroundColor: 'rgba(15, 23, 42, 0.9)',
              border: `1px solid ${isSelected ? '#38bdf8' : '#0284c7'}`,
              color: '#f8fafc',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
              userSelect: 'none'
            }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#22c55e' }} />
              <span>5-Axis CNC (8.0 kW)</span>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}
