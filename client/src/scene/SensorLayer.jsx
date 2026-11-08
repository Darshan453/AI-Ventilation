import React, { useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { getSensorPosition } from '../utils/coordinateTransforms';

/**
 * SensorLayer renders environmental IoT monitoring nodes:
 * - Operator breathing zone sensor (Y = 1.5m)
 * - Equipment hotspot sensor (Y = 2.2m)
 * - Exhaust air discharge sensor (Y = 4.5m)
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

  // Differentiate color based on height zone
  const isHotspot = sensor.height_zone === 'equipment_height';
  const isCeiling = sensor.height_zone === 'ceiling_height';
  
  let zoneColor = '#10b981'; // green for breathing zone
  if (isHotspot) zoneColor = '#f59e0b'; // amber for equipment hotspot
  if (isCeiling) zoneColor = '#8b5cf6'; // purple for exhaust

  const activeColor = isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : zoneColor);

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  // Ceiling suspension cable length
  const cableLength = Math.max(0.1, ceilingHeight - y);

  return (
    <group
      position={position}
      onClick={handleClick}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
      onPointerOut={() => setHovered(false)}
    >
      {/* 1. Thin Suspension Cable from Ceiling (Y = ceilingHeight) */}
      <mesh position={[0, cableLength / 2, 0]}>
        <cylinderGeometry args={[0.008, 0.008, cableLength, 8]} />
        <meshBasicMaterial color="#64748b" />
      </mesh>

      {/* 2. Sensor Node Pod Body */}
      <mesh castShadow>
        <cylinderGeometry args={[0.12, 0.12, 0.22, 16]} />
        <meshStandardMaterial
          color="#1e293b"
          metalness={0.7}
          roughness={0.2}
        />
      </mesh>

      {/* 3. Glowing LED Status Ring */}
      <mesh position={[0, 0, 0]}>
        <torusGeometry args={[0.13, 0.02, 12, 24]} />
        <meshBasicMaterial color={activeColor} />
      </mesh>

      {/* 4. Antenna / Probe Tip */}
      <mesh position={[0, -0.15, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 0.1, 8]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.1} />
      </mesh>

      {/* 5. Highlight Halo when Selected */}
      {isSelected && (
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.3, 16, 16]} />
          <meshBasicMaterial color="#38bdf8" wireframe={true} transparent opacity={0.5} />
        </mesh>
      )}
    </group>
  );
}

