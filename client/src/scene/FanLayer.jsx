import React, { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAppStore } from '../store/useAppStore';
import { getFanTransform } from '../utils/coordinateTransforms';

/**
 * FanLayer renders ventilation equipment:
 * - High-level wall exhaust fan (cowl, hub, spinning impeller)
 * - Pedestal man-cooler fan (base, vertical column, directional head with yaw & pitch)
 */
export default function FanLayer() {
  const factoryData = useAppStore((state) => state.factoryData);
  const showFans = useAppStore((state) => state.showFans);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  if (!showFans) return null;

  const fans = factoryData?.fans || [];

  return (
    <group name="factory_fans_layer">
      {fans.map((fan) => {
        const isSelected = selectedObject?.id === fan.id;
        const transform = getFanTransform(fan);

        return (
          <FanItem
            key={fan.id}
            fan={fan}
            transform={transform}
            isSelected={isSelected}
            onSelect={() => setSelectedObject({
              ...fan,
              objectCategory: 'Ventilation Fan Equipment',
              coordinates: `(${fan.x_m}m, ${fan.y_m}m, ${fan.z_m}m)`,
              specs: {
                'Fan Type': fan.type.toUpperCase().replace('_', ' '),
                'Rated Airflow': `${fan.rated_airflow_cfm?.toLocaleString()} CFM (${transform.airflowM3s.toFixed(3)} m³/s)`,
                'Rated Power': `${fan.rated_power_kw} kW`,
                'Operating Speed': `${fan.current_speed_rpm || 0} RPM`,
                'Orientation': `Yaw: ${fan.rotation_deg_y}°, Pitch: ${fan.tilt_deg_x}°`,
                'Operating Status': fan.status.toUpperCase()
              }
            })}
          />
        );
      })}
    </group>
  );
}

function FanItem({ fan, transform, isSelected, onSelect }) {
  const [hovered, setHovered] = useState(false);
  const bladesRef = useRef();

  const isWallExhaust = fan.type === 'wall_exhaust';
  const diameter = fan.diameter_m || (isWallExhaust ? 1.2 : 0.8);
  const radius = diameter / 2;
  const isRunning = fan.status === 'running';

  // Spin impeller if fan is running
  useFrame((_, delta) => {
    if (isRunning && bladesRef.current) {
      bladesRef.current.rotation.z += delta * 12; // visual spinning
    }
  });

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  const highlightColor = isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : (isRunning ? '#0284c7' : '#64748b'));

  return (
    <group
      position={transform.position}
      onClick={handleClick}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
    >
      {/* CASE A: Wall Exhaust Fan */}
      {isWallExhaust ? (
        <group rotation={[0, 0, 0]}>
          {/* Circular Wall Shroud / Cowl */}
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[radius, radius * 1.05, 0.35, 24]} />
            <meshStandardMaterial
              color={highlightColor}
              metalness={0.6}
              roughness={0.3}
            />
          </mesh>

          {/* Central Motor Hub */}
          <mesh position={[0, 0, 0]}>
            <cylinderGeometry args={[radius * 0.3, radius * 0.3, 0.4, 16]} />
            <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
          </mesh>

          {/* Spinning Impeller Blades */}
          <group ref={bladesRef} position={[0, 0, 0]}>
            {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((angle, idx) => (
              <mesh key={idx} rotation={[0, 0, angle]} position={[0, 0, 0]}>
                <boxGeometry args={[radius * 0.8, 0.08, 0.02]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.3} />
              </mesh>
            ))}
          </group>
        </group>
      ) : (
        /* CASE B: Pedestal Man-Cooler Fan */
        <group>
          {/* Heavy Cast-Iron Floor Base Plate */}
          <mesh position={[0, 0.05, 0]} castShadow>
            <cylinderGeometry args={[0.4, 0.45, 0.1, 20]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.4} />
          </mesh>

          {/* Vertical Telescopic Column */}
          <mesh position={[0, 0.8, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 1.5, 12]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
          </mesh>

          {/* Directional Fan Head (Applies Yaw & Pitch) */}
          <group position={[0, 1.6, 0]} rotation={transform.rotation}>
            {/* Fan Cage / Wire Guard */}
            <mesh castShadow>
              <cylinderGeometry args={[radius, radius, 0.2, 20]} rotation={[Math.PI / 2, 0, 0]} />
              <meshStandardMaterial
                color={highlightColor}
                metalness={0.5}
                roughness={0.3}
                wireframe={false}
              />
            </mesh>

            {/* Rear Motor Housing */}
            <mesh position={[0, 0, -0.15]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.12, 0.12, 0.2, 16]} />
              <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
            </mesh>

            {/* Spinning Blades */}
            <group ref={bladesRef}>
              {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((angle, idx) => (
                <mesh key={idx} rotation={[0, 0, angle]}>
                  <boxGeometry args={[radius * 0.85, 0.07, 0.02]} />
                  <meshStandardMaterial color="#f8fafc" metalness={0.7} roughness={0.2} />
                </mesh>
              ))}
            </group>
          </group>
        </group>
      )}
    </group>
  );
}

