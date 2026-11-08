import React, { useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { getEquipmentCenter } from '../utils/coordinateTransforms';

/**
 * EquipmentLayer renders industrial machinery:
 * - Heat Treatment Tempering Furnace with refractory body, exhaust flue, and thermal indicator
 * - 5-Axis CNC Milling Center with enclosure, inspection glass, and control console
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
                'Thermal Impact': eq.sensible_heat_emission_kw > 20 ? 'HIGH HEAT SOURCE' : 'Moderate'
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
  const { length_m: L, height_m: H, width_m: W, category } = equipment;

  const isFurnace = category === 'furnace';

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  const bodyColor = isSelected ? '#38bdf8' : (hovered ? '#475569' : (isFurnace ? '#334155' : '#1e293b'));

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
          metalness={0.5}
          roughness={0.4}
        />
      </mesh>

      {/* 2. Furnace Specific Details (Exhaust Flue & Thermal Slit) */}
      {isFurnace && (
        <group>
          {/* Top Exhaust Hood / Flue Duct */}
          <mesh position={[0, H / 2 + 0.6, 0]} castShadow>
            <cylinderGeometry args={[0.5, 0.7, 1.2, 16]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
          </mesh>

          {/* Thermal Glow Hearth Window (indicating 68°C surface) */}
          <mesh position={[0, 0, W / 2 + 0.02]}>
            <planeGeometry args={[L * 0.6, H * 0.35]} />
            <meshBasicMaterial color={isSelected ? '#38bdf8' : '#ea580c'} />
          </mesh>

          {/* Safety Warning Perimeter Band on Floor */}
          <mesh position={[0, -H / 2 + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[L + 0.8, W + 0.8]} />
            <meshBasicMaterial color="#d97706" wireframe={true} />
          </mesh>
        </group>
      )}

      {/* 3. CNC Milling Machine Specific Details (Inspection Window & Pendant) */}
      {!isFurnace && (
        <group>
          {/* Safety Glass Operator Viewing Window */}
          <mesh position={[0, H * 0.1, W / 2 + 0.02]}>
            <planeGeometry args={[L * 0.5, H * 0.45]} />
            <meshStandardMaterial color="#0284c7" roughness={0.1} metalness={0.9} transparent opacity={0.65} />
          </mesh>

          {/* CNC Spindle Upper Housing */}
          <mesh position={[0, H / 2 + 0.25, 0]}>
            <boxGeometry args={[L * 0.4, 0.5, W * 0.5]} />
            <meshStandardMaterial color="#0284c7" metalness={0.6} roughness={0.3} />
          </mesh>

          {/* Operator Control Console Arm */}
          <mesh position={[L / 2 + 0.2, H * 0.1, W * 0.3]}>
            <boxGeometry args={[0.3, 0.5, 0.3]} />
            <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.2} />
          </mesh>
        </group>
      )}
    </group>
  );
}

