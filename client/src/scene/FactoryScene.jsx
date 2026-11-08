import React, { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import * as THREE from 'three';

import { useAppStore } from '../store/useAppStore';
import FactoryStructure from './FactoryStructure';
import OpeningsLayer from './OpeningsLayer';
import EquipmentLayer from './EquipmentLayer';
import FanLayer from './FanLayer';
import GhostBaselineFans from './GhostBaselineFans';
import SensorLayer from './SensorLayer';
import WorkstationLayer from './WorkstationLayer';
import CoordinateGuides from './CoordinateGuides';

/**
 * FactoryScene combines all modular 3D layers and handles camera framing
 */
export default function FactoryScene() {
  const { camera } = useThree();
  const factoryData = useAppStore((state) => state.factoryData);
  const showGrid = useAppStore((state) => state.showGrid);
  const cameraFitTrigger = useAppStore((state) => state.cameraFitTrigger);

  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };
  const { length_m: L, width_m: W, height_m: H } = dimensions;

  // Handle "Fit Factory to Viewport" trigger
  useEffect(() => {
    if (cameraFitTrigger > 0) {
      // Optimal isometric angle looking from South-East into the cutaway factory
      const target = new THREE.Vector3(L / 2, H * 0.35, W / 2);
      const camPos = new THREE.Vector3(L * 1.05, H * 2.2, W * 1.85);

      camera.position.copy(camPos);
      camera.lookAt(target);
    }
  }, [cameraFitTrigger, L, W, H, camera]);

  return (
    <group name="factory_scene_root">
      {/* 1. Floor Metric Grid */}
      {showGrid && (
        <Grid
          position={[L / 2, 0, W / 2]}
          args={[Math.max(L * 1.8, 40), Math.max(W * 1.8, 30)]}
          cellSize={1.0} // 1m metric grid lines
          cellThickness={0.7}
          cellColor="#1e293b"
          sectionSize={5.0} // 5m major structural grid lines
          sectionThickness={1.4}
          sectionColor="#334155"
          fadeDistance={90}
          fadeStrength={1}
        />
      )}

      {/* 2. Structural Building Shell (Floor, Segmented Walls with Openings, Columns, Trusses) */}
      <FactoryStructure />

      {/* 3. Openings & Apertures (Louvers, Dampers, Personnel Doors) */}
      <OpeningsLayer />

      {/* 4. Industrial Equipment & Machinery */}
      <EquipmentLayer />

      {/* 5. Ventilation Fans (Wall Exhaust & Pedestal Fans) */}
      <FanLayer />

      {/* 5b. Ghost Baseline Fans (Shows original layout when scenario is active) */}
      <GhostBaselineFans />

      {/* 6. Environmental IoT Sensor Pods */}
      <SensorLayer />

      {/* 7. Operator Workstations */}
      <WorkstationLayer />

      {/* 8. Coordinate Axes Guides (+X East, +Y Up, +Z South) */}
      <CoordinateGuides />
    </group>
  );
}

