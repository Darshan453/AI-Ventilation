import React, { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Edges, Html, TransformControls } from '@react-three/drei';
import * as THREE from 'three';

import { useAppStore } from '../store/useAppStore';
import { getFanTransform } from '../utils/coordinateTransforms';
import AirflowCone from './AirflowCone';

/**
 * FanLayer renders ventilation equipment:
 * - High-level wall exhaust fan (cowl, hub, spinning impeller, inward suction capture envelope)
 * - Pedestal man-cooler fan (base, vertical column, directional head with yaw & pitch, forward jet cone)
 * - Decoupled TransformControls Gizmo:
 *   - Translation attaches to floor base assembly (fanBaseRef)
 *   - Rotation attaches to directional fan head (fanHeadRef)
 * - Strict schema status: ["running", "idle", "maintenance", "off"]
 */
export default function FanLayer() {
  const factoryData = useAppStore((state) => state.factoryData);
  const showFans = useAppStore((state) => state.showFans);
  const showAirflowCones = useAppStore((state) => state.showAirflowCones);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);
  const gizmoMode = useAppStore((state) => state.gizmoMode);
  const setIsGizmoDragging = useAppStore((state) => state.setIsGizmoDragging);
  const updateFan = useAppStore((state) => state.updateFan);

  if (!showFans) return null;

  const fans = factoryData?.fans || [];
  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };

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
            dimensions={dimensions}
            isSelected={isSelected}
            gizmoMode={gizmoMode}
            showAirflowCones={showAirflowCones}
            setIsGizmoDragging={setIsGizmoDragging}
            onUpdateFan={(updates) => updateFan(fan.id, updates)}
            onSelect={() => setSelectedObject({
              ...fan,
              objectCategory: 'Ventilation Fan Equipment',
              coordinates: `(${fan.x_m}m, ${fan.y_m}m, ${fan.z_m}m)`,
              specs: {
                'Fan Type': fan.type.toUpperCase().replace('_', ' '),
                'Rated Airflow': `${fan.rated_airflow_cfm?.toLocaleString()} CFM (${transform.airflowM3s.toFixed(3)} m³/s)`,
                'Rated Power': `${fan.rated_power_kw} kW`,
                'Operating Speed': `${fan.current_speed_rpm || 0} RPM`,
                'Orientation': `Yaw: ${Math.round(fan.rotation_deg_y)}°, Pitch: ${Math.round(fan.tilt_deg_x)}°`,
                'Operating Status': fan.status.toUpperCase()
              }
            })}
          />
        );
      })}
    </group>
  );
}

function FanItem({
  fan,
  transform,
  dimensions,
  isSelected,
  gizmoMode,
  showAirflowCones,
  setIsGizmoDragging,
  onUpdateFan,
  onSelect
}) {
  const [hovered, setHovered] = useState(false);
  const fanBaseRef = useRef(); // Entire assembly (translation target)
  const fanHeadRef = useRef(); // Directional head at Y=1.6m (rotation target)
  const bladesRef = useRef();

  const isWallExhaust = fan.type === 'wall_exhaust';
  const diameter = fan.diameter_m || (isWallExhaust ? 1.2 : 0.8);
  const radius = diameter / 2;
  const isRunning = fan.status === 'running';

  // Spin impeller when running
  useFrame((_, delta) => {
    if (isRunning && bladesRef.current) {
      bladesRef.current.rotation.z += delta * 14;
    }
  });

  const handleClick = (e) => {
    e.stopPropagation();
    onSelect();
  };

  // 1. Translation Handler (moves the assembly across floor or along wall)
  const handleTranslateChange = () => {
    if (!fanBaseRef.current) return;
    const pos = fanBaseRef.current.position;

    if (isWallExhaust) {
      const clampedX = Math.max(0.6, Math.min(pos.x, dimensions.length_m - 0.6));
      const clampedY = Math.max(0.6, Math.min(pos.y, dimensions.height_m - 0.6));
      onUpdateFan({
        x_m: parseFloat(clampedX.toFixed(2)),
        y_m: parseFloat(clampedY.toFixed(2)),
        z_m: 0.1
      });
    } else {
      const clampedX = Math.max(0.6, Math.min(pos.x, dimensions.length_m - 0.6));
      const clampedZ = Math.max(0.6, Math.min(pos.z, dimensions.width_m - 0.6));
      onUpdateFan({
        x_m: parseFloat(clampedX.toFixed(2)),
        y_m: 0.0,
        z_m: parseFloat(clampedZ.toFixed(2))
      });
    }
  };

  // 2. Rotation Handler (aims the fan head: yaw around Y, pitch around X)
  const handleRotateChange = () => {
    if (!fanHeadRef.current) return;
    const rot = fanHeadRef.current.rotation;

    const yawDeg = ((rot.y * 180) / Math.PI) % 360;
    const normalizedYaw = yawDeg < 0 ? yawDeg + 360 : yawDeg;
    const pitchDeg = ((rot.x * 180) / Math.PI);
    const clampedPitch = Math.max(-45, Math.min(45, pitchDeg));

    onUpdateFan({
      rotation_deg_y: parseFloat(normalizedYaw.toFixed(1)),
      tilt_deg_x: parseFloat(clampedPitch.toFixed(1))
    });
  };

  const highlightColor = isSelected ? '#38bdf8' : (hovered ? '#60a5fa' : (isRunning ? '#0284c7' : '#64748b'));

  return (
    <>
      <group
        ref={fanBaseRef}
        position={transform.position}
        onClick={handleClick}
        onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }}
        onPointerOut={() => setHovered(false)}
      >
        {/* CASE A: Wall Exhaust Fan (Fixed wall aperture) */}
        {isWallExhaust ? (
          <group
            rotation={[
              ((fan.tilt_deg_x || 0) * Math.PI) / 180,
              ((fan.rotation_deg_y || 0) * Math.PI) / 180,
              0
            ]}
          >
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

            {/* Inward Suction Airflow Capture Envelope */}
            {showAirflowCones && isRunning && (
              <AirflowCone fan={fan} dimensions={dimensions} />
            )}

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
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: isRunning ? '#10b981' : '#64748b' }} />
                <span>Wall Exhaust ({fan.rated_airflow_cfm?.toLocaleString()} CFM)</span>
              </div>
            </Html>
          </group>
        ) : (
          /* CASE B: Pedestal Man-Cooler Fan (Floor base + Articulated head) */
          <group>
            {/* Fixed Floor Base Assembly (Stays on ground) */}
            <mesh position={[0, 0.05, 0]} castShadow>
              <cylinderGeometry args={[0.42, 0.45, 0.1, 24]} />
              <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
              <Edges color="#475569" threshold={20} />
            </mesh>

            {/* Vertical Steel Stand Column */}
            <mesh position={[0, 0.8, 0]} castShadow>
              <cylinderGeometry args={[0.045, 0.045, 1.5, 16]} />
              <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.2} />
            </mesh>

            {/* Directional Fan Head (Separate transformation target for Rotation Gizmo) */}
            <group ref={fanHeadRef} position={[0, 1.6, 0]} rotation={transform.rotation}>
              {/* Fan Cage Rim */}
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

              {/* Forward Expanding Cooling Airflow Jet Cone */}
              {showAirflowCones && isRunning && (
                <AirflowCone fan={fan} dimensions={dimensions} />
              )}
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
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: isRunning ? '#10b981' : '#64748b' }} />
                <span>Pedestal Fan ({fan.rated_airflow_cfm?.toLocaleString()} CFM • {Math.round(fan.rotation_deg_y)}° Yaw)</span>
              </div>
            </Html>
          </group>
        )}
      </group>

      {/* 3. TransformControls Gizmo (Decoupled Targets: Base for Translate, Head for Rotate) */}
      {isSelected && gizmoMode === 'translate' && fanBaseRef.current && (
        <TransformControls
          object={fanBaseRef.current}
          mode="translate"
          showX={true}
          showY={isWallExhaust} // Wall fan moves on wall face (X, Y)
          showZ={!isWallExhaust} // Pedestal fan moves on floor (X, Z)
          onDraggingChange={(e) => setIsGizmoDragging(e.value)}
          onObjectChange={handleTranslateChange}
        />
      )}

      {isSelected && gizmoMode === 'rotate' && !isWallExhaust && fanHeadRef.current && (
        <TransformControls
          object={fanHeadRef.current}
          mode="rotate"
          showX={true} // Pitch
          showY={true} // Yaw
          showZ={false}
          onDraggingChange={(e) => setIsGizmoDragging(e.value)}
          onObjectChange={handleRotateChange}
        />
      )}
    </>
  );
}
