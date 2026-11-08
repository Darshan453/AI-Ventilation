import React, { useState } from 'react';
import { Html } from '@react-three/drei';
import { useAppStore } from '../store/useAppStore';
import { getSensorPosition } from '../utils/coordinateTransforms';

/**
 * SensorLayer renders environmental IoT monitoring nodes:
 * - Operator breathing zone sensor (Y = 1.5m, Green)
 * - Equipment hotspot sensor (Y = 2.2m, Amber/Red)
 * - Exhaust air discharge sensor (Y = 4.5m, Purple)
 */
export default function SensorLayer() {
  const factoryData = useAppStore((state) => state.factoryData);
  const showSensors = useAppStore((state) => state.showSensors);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  if (!showSensors) return null;

  const sensors = factoryData?.sensors || [];
  const ceilingHeight = factoryData?.dimensions?.height_m ?? 6.5;

  return (
    <group name="factory_sensors_layer">
      {sensors.map((sensor) => {
        const isSelected = selectedObject?.id === sensor.id;
        const position = getSensorPosition(sensor);

        return (
          <SensorItem
            key={sensor.id}
            sensor={sensor}
            position={position}
            ceilingHeight={ceilingHeight}
            isSelected={isSelected}
            onSelect={() => setSelectedObject({
              ...sensor,
              objectCategory: 'IoT Environmental Sensor Pod',
              coordinates: `(${sensor.x_m}m, ${sensor.y_m}m, ${sensor.z_m}m)`,
              specs: {
                'Hardware Node ID': sensor.hardware_node_id || 'ESP32_DEV',
                'Sensor Type': sensor.sensor_type?.replace('_', ' ').toUpperCase(),
                'Height Zone': sensor.height_zone?.replace('_', ' ').toUpperCase(),
                'Max Temp Threshold': `${sensor.target_thresholds?.max_temp_c ?? 30} °C`,
                'Max Humidity Threshold': `${sensor.target_thresholds?.max_humidity_pct ?? 65} %`,
                'Min Velocity Threshold': `${sensor.target_thresholds?.min_velocity_ms ?? 0.3} m/s`,
                'Telemetry Status': sensor.status?.toUpperCase()
              }
            })}
          />
        );
      })}
    </group>
  );
}

function SensorItem({ sensor, position, ceilingHeight, isSelected, onSelect }) {
  const [hovered, setHovered] = useState(false);
  const [x, y, z] = position;

  const isHotspot = sensor.height_zone === 'equipment_height';
  const isCeiling = sensor.height_zone === 'ceiling_height';
  
  let zoneColor = '#10b981'; // Green for breathing zone
  let labelText = 'Sensor 01 (Breathing Zone)';
  if (isHotspot) {
    zoneColor = '#f59e0b'; // Amber for hotspot
    labelText = 'Sensor 02 (Furnace Hotspot)';
  } else if (isCeiling) {
    zoneColor = '#a855f7'; // Purple for ceiling discharge
    labelText = 'Sensor 03 (Exhaust Discharge)';
  }

  const activeColor = isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : zoneColor);

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  const cableLength = Math.max(0.1, ceilingHeight - y);

  return (
    <group
      position={position}
      onClick={handleClick}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
    >
      {/* 1. Suspension Cable from Ceiling */}
      <mesh position={[0, cableLength / 2, 0]}>
        <cylinderGeometry args={[0.01, 0.01, cableLength, 8]} />
        <meshBasicMaterial color="#94a3b8" />
      </mesh>

      {/* 2. Sensor Node Enclosure */}
      <mesh castShadow>
        <cylinderGeometry args={[0.14, 0.14, 0.26, 16]} />
        <meshStandardMaterial
          color="#1e293b"
          metalness={0.7}
          roughness={0.25}
        />
      </mesh>

      {/* 3. Glowing LED Status Torus */}
      <mesh position={[0, 0, 0]}>
        <torusGeometry args={[0.15, 0.025, 12, 24]} />
        <meshStandardMaterial
          color={activeColor}
          emissive={activeColor}
          emissiveIntensity={0.8}
        />
      </mesh>

      {/* 4. Sensor Sensing Tip */}
      <mesh position={[0, -0.18, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.1, 8]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.1} />
      </mesh>

      {/* 5. Highlight Ring when Selected */}
      {isSelected && (
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.32, 16, 16]} />
          <meshBasicMaterial color="#38bdf8" wireframe={true} transparent opacity={0.6} />
        </mesh>
      )}

      {/* 6. Floating Sensor Badge */}
      <Html position={[0, 0.45, 0]} center distanceFactor={20} pointerEvents="none">
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.3rem',
          padding: '0.15rem 0.45rem',
          borderRadius: '4px',
          backgroundColor: 'rgba(15, 23, 42, 0.92)',
          border: `1px solid ${isSelected ? '#38bdf8' : zoneColor}`,
          color: '#f8fafc',
          fontSize: '10px',
          fontWeight: 600,
          whiteSpace: 'nowrap',
          boxShadow: '0 2px 6px rgba(0,0,0,0.5)',
          userSelect: 'none'
        }}>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: zoneColor }} />
          <span>{labelText}</span>
        </div>
      </Html>
    </group>
  );
}
