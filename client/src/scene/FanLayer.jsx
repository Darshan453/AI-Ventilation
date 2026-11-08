import React, { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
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
      bladesRef.current.rotation.z += delta * 12;
    }
  });

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  const highlightColor = isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : '#0284c7');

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
              roughness={0.25}
            />
            <Edges color="#64748b" threshold={20} />
          </mesh>

          {/* Central Motor Hub */}
          <mesh position={[0, 0, 0]}>
            <cylinderGeometry args={[radius * 0.32, radius * 0.32, 0.4, 16]} />
            <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
          </mesh>

          {/* Spinning Impeller Blades */}
          <group ref={bladesRef} position={[0, 0, 0]}>
            {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((angle, idx) => (
              <mesh key={idx} rotation={[0, 0, angle]}>
                <boxGeometry args={[radius * 0.82, 0.09, 0.02]} />
                <meshStandardMaterial color="#f8fafc" metalness={0.7} roughness={0.2} />
              </mesh>
            ))}
          </group>

          {/* Floating Identification Tag */}
          <Html position={[0, radius + 0.5, 0]} center distanceFactor={22} pointerEvents="none">
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem',
              padding: '0.15rem 0.45rem',
              borderRadius: '4px',
              backgroundColor: 'rgba(15, 23, 42, 0.92)',
              border: `1px solid ${isSelected ? '#38bdf8' : '#0284c7'}`,
              color: '#f8fafc',
              fontSize: '10px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              userSelect: 'none'
            }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#0284c7' }} />
              <span>Wall Exhaust (8,500 CFM)</span>
            </div>
          </Html>
        </group>
      ) : (
        /* CASE B: Pedestal Man-Cooler Fan */
        <group>
          {/* Heavy Cast-Iron Floor Base Plate */}
          <mesh position={[0, 0.05, 0]} castShadow>
            <cylinderGeometry args={[0.42, 0.45, 0.1, 24]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
            <Edges color="#475569" threshold={20} />
          </mesh>

          {/* Vertical Steel Column */}
          <mesh position={[0, 0.8, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.045, 1.5, 16]} />
            <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.2} />
          </mesh>

          {/* Directional Fan Head (Yaw & Pitch) */}
          <group position={[0, 1.6, 0]} rotation={transform.rotation}>
            {/* Fan Cage / Guard Rim */}
            <mesh castShadow>
              <cylinderGeometry args={[radius, radius, 0.2, 24]} rotation={[Math.PI / 2, 0, 0]} />
              <meshStandardMaterial
                color={highlightColor}
                metalness={0.5}
                roughness={0.3}
              />
              <Edges color="#64748b" threshold={20} />
            </mesh>

            {/* Rear Motor Housing */}
            <mesh position={[0, 0, -0.16]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.13, 0.13, 0.22, 16]} />
              <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
            </mesh>

            {/* Spinning Blades */}
            <group ref={bladesRef}>
              {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((angle, idx) => (
                <mesh key={idx} rotation={[0, 0, angle]}>
                  <boxGeometry args={[radius * 0.85, 0.08, 0.02]} />
                  <meshStandardMaterial color="#f8fafc" metalness={0.7} roughness={0.2} />
                </mesh>
              ))}
            </group>
          </group>

          {/* Floating Identification Tag */}
          <Html position={[0, 2.4, 0]} center distanceFactor={22} pointerEvents="none">
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem',
              padding: '0.15rem 0.45rem',
              borderRadius: '4px',
              backgroundColor: 'rgba(15, 23, 42, 0.92)',
              border: `1px solid ${isSelected ? '#38bdf8' : '#38bdf8'}`,
              color: '#f8fafc',
              fontSize: '10px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              userSelect: 'none'
            }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#38bdf8' }} />
              <span>Pedestal Fan (4,800 CFM • 45° Yaw)</span>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}
