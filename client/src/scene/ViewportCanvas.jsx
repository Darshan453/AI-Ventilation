import React, { useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  Maximize2,
  Layers,
  Home,
  Box,
  Wind,
  Activity,
  Users,
  Compass,
  Grid as GridIcon,
  Move3d
} from 'lucide-react';

import { useAppStore } from '../store/useAppStore';
import FactoryScene from './FactoryScene';

export default function ViewportCanvas() {
  const controlsRef = useRef();

  const factoryData = useAppStore((state) => state.factoryData);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  // Viewport Toggles & Gizmo State from Store
  const showCeiling = useAppStore((state) => state.showCeiling);
  const setShowCeiling = useAppStore((state) => state.setShowCeiling);

  const wallDisplayMode = useAppStore((state) => state.wallDisplayMode);
  const setWallDisplayMode = useAppStore((state) => state.setWallDisplayMode);

  const showEquipment = useAppStore((state) => state.showEquipment);
  const setShowEquipment = useAppStore((state) => state.setShowEquipment);

  const showFans = useAppStore((state) => state.showFans);
  const setShowFans = useAppStore((state) => state.setShowFans);

  const showAirflowCones = useAppStore((state) => state.showAirflowCones);
  const setShowAirflowCones = useAppStore((state) => state.setShowAirflowCones);

  const showSensors = useAppStore((state) => state.showSensors);
  const setShowSensors = useAppStore((state) => state.setShowSensors);

  const showWorkstations = useAppStore((state) => state.showWorkstations);
  const setShowWorkstations = useAppStore((state) => state.setShowWorkstations);

  const showAxes = useAppStore((state) => state.showAxes);
  const setShowAxes = useAppStore((state) => state.setShowAxes);

  const showGrid = useAppStore((state) => state.showGrid);
  const setShowGrid = useAppStore((state) => state.setShowGrid);

  const gizmoMode = useAppStore((state) => state.gizmoMode);
  const setGizmoMode = useAppStore((state) => state.setGizmoMode);
  const isGizmoDragging = useAppStore((state) => state.isGizmoDragging);

  const fitFactoryToViewport = useAppStore((state) => state.fitFactoryToViewport);

  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };
  const { length_m: L, width_m: W, height_m: H } = dimensions;

  // Handle Fit View action
  const handleFitView = () => {
    fitFactoryToViewport();
    if (controlsRef.current) {
      controlsRef.current.target.set(L / 2, H * 0.35, W / 2);
      controlsRef.current.update();
    }
  };

  // Cycle wall display modes
  const handleCycleWallMode = () => {
    const modes = ['cutaway', 'full', 'wireframe', 'hidden'];
    const nextIdx = (modes.indexOf(wallDisplayMode) + 1) % modes.length;
    setWallDisplayMode(modes[nextIdx]);
  };

  // Cycle gizmo modes
  const handleCycleGizmoMode = () => {
    const modes = ['off', 'translate', 'rotate'];
    const nextIdx = (modes.indexOf(gizmoMode) + 1) % modes.length;
    setGizmoMode(modes[nextIdx]);
  };

  return (
    <div
      style={{
        flex: 1,
        position: 'relative',
        backgroundColor: '#090e17',
        overflow: 'hidden'
      }}
      onClick={() => setSelectedObject(null)}
    >
      {/* 3D WebGL Canvas */}
      <Canvas
        camera={{
          position: [L * 1.05, H * 2.2, W * 1.85],
          fov: 45,
          near: 0.1,
          far: 1000
        }}
        shadows
        style={{ width: '100%', height: '100%' }}
      >
        <color attach="background" args={['#090e17']} />

        {/* High-visibility Industrial Studio Lighting */}
        <hemisphereLight skyColor="#e2e8f0" groundColor="#1e293b" intensity={1.15} />
        <ambientLight intensity={1.0} />

        <directionalLight
          position={[L * 1.3, H * 3.2, W * 1.3]}
          intensity={1.75}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={0.5}
          shadow-camera-far={120}
          shadow-camera-left={-25}
          shadow-camera-right={25}
          shadow-camera-top={25}
          shadow-camera-bottom={-25}
        />
        <directionalLight position={[-L * 0.4, H * 2.0, W * 1.6]} intensity={0.9} />

        {/* Overhead High-Bay Industrial Factory Downlights */}
        <pointLight position={[7, 5.8, 8]} intensity={1.5} distance={18} decay={1.5} color="#f8fafc" />
        <pointLight position={[17, 5.8, 4.5]} intensity={1.6} distance={18} decay={1.5} color="#ffedd5" />

        {/* Orbit Controls (Automatically disabled during TransformControls dragging) */}
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enabled={!isGizmoDragging}
          target={[L / 2, H * 0.35, W / 2]}
          maxPolarAngle={Math.PI / 2.05}
          minDistance={3}
          maxDistance={120}
          enableDamping
          dampingFactor={0.06}
        />

        {/* Complete Factory 3D Scene */}
        <FactoryScene />
      </Canvas>

      {/* Floating Viewport Controls Toolbar */}
      <div style={{
        position: 'absolute',
        top: '1rem',
        left: '1rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.4rem',
        backgroundColor: 'rgba(12, 18, 32, 0.92)',
        backdropFilter: 'blur(8px)',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.35rem 0.5rem',
        zIndex: 5
      }}>
        {/* Fit to Viewport Button */}
        <button
          onClick={(e) => { e.stopPropagation(); handleFitView(); }}
          title="Fit Factory to Viewport"
          style={toolbarBtnStyle(false)}
        >
          <Maximize2 size={14} />
          <span style={{ fontSize: '0.7rem' }}>Fit View</span>
        </button>

        <div style={{ width: '1px', height: '18px', backgroundColor: '#334155', margin: '0 0.15rem' }} />

        {/* Wall Mode Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); handleCycleWallMode(); }}
          title={`Walls: ${wallDisplayMode.toUpperCase()} (Click to toggle)`}
          style={toolbarBtnStyle(wallDisplayMode !== 'hidden')}
        >
          <Layers size={14} />
          <span style={{ fontSize: '0.7rem', textTransform: 'capitalize' }}>Walls: {wallDisplayMode}</span>
        </button>

        {/* Ceiling Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowCeiling(!showCeiling); }}
          title="Toggle Ceiling"
          style={toolbarBtnStyle(showCeiling)}
        >
          <Home size={14} />
          <span style={{ fontSize: '0.7rem' }}>Ceiling</span>
        </button>

        {/* Equipment Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowEquipment(!showEquipment); }}
          title="Toggle Industrial Machinery"
          style={toolbarBtnStyle(showEquipment)}
        >
          <Box size={14} />
          <span style={{ fontSize: '0.7rem' }}>Machinery</span>
        </button>

        {/* Fans Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowFans(!showFans); }}
          title="Toggle Ventilation Fans"
          style={toolbarBtnStyle(showFans)}
        >
          <Wind size={14} />
          <span style={{ fontSize: '0.7rem' }}>Fans</span>
        </button>

        {/* Airflow Cones Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowAirflowCones(!showAirflowCones); }}
          title="Toggle Analytical Airflow Jet Cones"
          style={toolbarBtnStyle(showAirflowCones)}
        >
          <Wind size={14} color={showAirflowCones ? '#38bdf8' : '#64748b'} />
          <span style={{ fontSize: '0.7rem' }}>Airflow Cones</span>
        </button>

        {/* Gizmo Mode Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); handleCycleGizmoMode(); }}
          title="Cycle Transform Gizmo Mode (Off / Translate / Rotate)"
          style={toolbarBtnStyle(gizmoMode !== 'off')}
        >
          <Move3d size={14} color={gizmoMode !== 'off' ? '#f59e0b' : '#64748b'} />
          <span style={{ fontSize: '0.7rem', textTransform: 'capitalize' }}>Gizmo: {gizmoMode}</span>
        </button>

        {/* Sensors Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowSensors(!showSensors); }}
          title="Toggle Environmental Sensors"
          style={toolbarBtnStyle(showSensors)}
        >
          <Activity size={14} />
          <span style={{ fontSize: '0.7rem' }}>Sensors</span>
        </button>

        {/* Workstations Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowWorkstations(!showWorkstations); }}
          title="Toggle Operator Workstations"
          style={toolbarBtnStyle(showWorkstations)}
        >
          <Users size={14} />
          <span style={{ fontSize: '0.7rem' }}>Stations</span>
        </button>

        {/* Axes Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowAxes(!showAxes); }}
          title="Toggle Coordinate Axes"
          style={toolbarBtnStyle(showAxes)}
        >
          <Compass size={14} />
        </button>

        {/* Grid Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); setShowGrid(!showGrid); }}
          title="Toggle Ground Metric Grid"
          style={toolbarBtnStyle(showGrid)}
        >
          <GridIcon size={14} />
        </button>
      </div>

      {/* Coordinate Inset Legend */}
      <div style={{
        position: 'absolute',
        bottom: '1rem',
        left: '1rem',
        backgroundColor: 'rgba(12, 18, 32, 0.92)',
        backdropFilter: 'blur(8px)',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.6rem 0.85rem',
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.3rem',
        fontSize: '0.68rem',
        color: '#94a3b8'
      }}>
        <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.72rem', display: 'flex', justifyContent: 'space-between' }}>
          <span>Right-Handed Coordinate Standards</span>
          <span style={{ color: '#38bdf8', fontFamily: 'monospace' }}>Origin: NW (0,0,0)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ color: '#ef4444', fontWeight: 700 }}>■ +X East ({L}m)</span>
          <span style={{ color: '#22c55e', fontWeight: 700 }}>■ +Y Up ({H}m)</span>
          <span style={{ color: '#3b82f6', fontWeight: 700 }}>■ +Z South ({W}m)</span>
        </div>
        <div style={{ fontSize: '0.62rem', color: '#64748b' }}>
          Real physical gaps for all wall openings • Units in metres
        </div>
      </div>
    </div>
  );
}

function toolbarBtnStyle(isActive) {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    padding: '0.3rem 0.55rem',
    borderRadius: '5px',
    border: '1px solid',
    borderColor: isActive ? '#0284c7' : '#334155',
    backgroundColor: isActive ? '#0369a130' : 'transparent',
    color: isActive ? '#38bdf8' : '#94a3b8',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    outline: 'none'
  };
}
