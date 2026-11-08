import React from 'react';
import { 
  Info, 
  Layers, 
  Maximize2, 
  Zap, 
  Wind, 
  Thermometer, 
  MousePointer, 
  Move3d, 
  Compass, 
  CheckCircle2, 
  XCircle, 
  Cpu, 
  Activity, 
  Box, 
  Users, 
  RotateCw, 
  Power, 
  RotateCcw,
  Lock
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { 
  calculateDischargeVelocity, 
  calculateThrowDistance, 
  getAirflowConeGeometry, 
  TERMINAL_VELOCITY_MS 
} from '../utils/airflowThrow';

export default function RightPanel() {
  const factoryData = useAppStore((state) => state.factoryData);
  const selectedObject = useAppStore((state) => state.selectedObject);
  const setSelectedObject = useAppStore((state) => state.setSelectedObject);

  const gizmoMode = useAppStore((state) => state.gizmoMode);
  const setGizmoMode = useAppStore((state) => state.setGizmoMode);
  const updateFan = useAppStore((state) => state.updateFan);
  const resetFanToBaseline = useAppStore((state) => state.resetFanToBaseline);

  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5, volume_m3: 2184 };
  const equipment = factoryData?.equipment || [];
  const fans = factoryData?.fans || [];
  const sensors = factoryData?.sensors || [];
  const openings = factoryData?.openings || [];
  const workstations = factoryData?.worker_stations || [];

  // Derive total thermal loads and airflows dynamically from JSON
  const totalHeatKw = equipment.reduce((acc, eq) => acc + (eq.sensible_heat_emission_kw || 0), 0);
  const totalFanCfm = fans.reduce((acc, f) => acc + (f.rated_airflow_cfm || 0), 0);
  const floorAreaM2 = dimensions.length_m * dimensions.width_m;

  const isFanSelected = selectedObject?.objectCategory === 'Ventilation Fan Equipment';
  const activeFan = isFanSelected ? fans.find((f) => f.id === selectedObject.id) : null;
  const isWallExhaust = activeFan?.type === 'wall_exhaust';

  // Analytical Jet Throw / Suction Calculations (Fixes Issue 5 & 6)
  const coneParams = activeFan ? getAirflowConeGeometry(activeFan, dimensions) : null;

  // Helper to select an entity from the quick list
  const handleSelectEquipment = (eq) => {
    setSelectedObject({
      ...eq,
      objectCategory: 'Industrial Machinery',
      coordinates: `(${eq.x_m}m, ${eq.y_m}m, ${eq.z_m}m)`,
      specs: {
        'Category': eq.category.toUpperCase().replace('_', ' '),
        'Footprint (L × W × H)': `${eq.length_m}m × ${eq.width_m}m × ${eq.height_m}m`,
        'Sensible Heat Emission': `${eq.sensible_heat_emission_kw} kW`,
        'Surface Temperature': `${eq.surface_temperature_c} °C`,
        'Thermal Impact': eq.sensible_heat_emission_kw > 20 ? 'HIGH HEAT SOURCE (Primary Hotspot)' : 'Moderate'
      }
    });
  };

  const handleSelectFan = (fan) => {
    setSelectedObject({
      ...fan,
      objectCategory: 'Ventilation Fan Equipment',
      coordinates: `(${fan.x_m}m, ${fan.y_m}m, ${fan.z_m}m)`,
      specs: {
        'Fan Type': fan.type.toUpperCase().replace('_', ' '),
        'Rated Airflow': `${fan.rated_airflow_cfm?.toLocaleString()} CFM`,
        'Rated Power': `${fan.rated_power_kw} kW`,
        'Operating Speed': `${fan.current_speed_rpm || 0} RPM`,
        'Orientation': `Yaw: ${Math.round(fan.rotation_deg_y)}°, Pitch: ${Math.round(fan.tilt_deg_x)}°`,
        'Operating Status': fan.status.toUpperCase()
      }
    });
  };

  const handleSelectSensor = (sensor) => {
    setSelectedObject({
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
    });
  };

  const handleSelectOpening = (op) => {
    setSelectedObject({
      ...op,
      objectCategory: 'Opening / Ventilation Aperture',
      coordinates: `(${op.x_m}m, ${op.y_m}m, ${op.z_m}m)`,
      specs: {
        'Wall Location': op.wall.toUpperCase(),
        'Aperture Dimensions': `${op.width_m}m (W) × ${op.height_m}m (H)`,
        'Effective Area': `${op.effective_area_m2 ?? (op.width_m * op.height_m * 0.7).toFixed(2)} m²`,
        'Discharge Coeff (Cd)': op.discharge_coefficient ?? 0.60
      }
    });
  };

  const handleSelectWorkstation = (ws) => {
    setSelectedObject({
      ...ws,
      objectCategory: 'Operator Workstation',
      coordinates: `(${ws.x_m}m, ${ws.y_m || 0}m, ${ws.z_m}m)`,
      specs: {
        'Workstation Name': ws.name,
        'Shift Occupancy': ws.shift_occupancy.toUpperCase(),
        'Target Air Comfort': 'Air Velocity ≥ 0.3 m/s, Temp ≤ 30°C',
        'Exposure Priority': ws.shift_occupancy === 'continuous' ? 'HIGH (Continuous Shift)' : 'Medium (Intermittent)'
      }
    });
  };

  return (
    <aside style={{
      width: '320px',
      backgroundColor: '#0c1220',
      borderLeft: '1px solid #1e293b',
      display: 'flex',
      flexDirection: 'column',
      padding: '1rem',
      gap: '1rem',
      overflowY: 'auto',
      fontSize: '0.75rem',
      userSelect: 'none'
    }}>
      {/* Panel Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #1e293b', paddingBottom: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, color: '#f8fafc', fontSize: '0.82rem' }}>
          <Info size={15} color="#38bdf8" />
          <span>Engineering Telemetry</span>
        </div>
        <span style={{ fontSize: '0.65rem', color: '#64748b', textTransform: 'uppercase', fontFamily: 'monospace' }}>
          {factoryData?.zone_id || 'zone_pilot'}
        </span>
      </div>

      {/* SECTION 1: Selected Object Inspector */}
      {selectedObject ? (
        <div style={{
          backgroundColor: '#131b2e',
          border: '1px solid #0284c7',
          borderRadius: '8px',
          padding: '0.85rem',
          boxShadow: '0 4px 12px rgba(2, 132, 199, 0.2)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.4rem' }}>
            <span style={{
              fontSize: '0.62rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#38bdf8',
              backgroundColor: '#0284c725',
              padding: '0.15rem 0.45rem',
              borderRadius: '4px'
            }}>
              {selectedObject.objectCategory || 'Selected Object'}
            </span>
            <button
              onClick={() => setSelectedObject(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                fontSize: '0.75rem',
                padding: '0 0.2rem'
              }}
              title="Deselect"
            >
              ✕
            </button>
          </div>

          <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#f8fafc', marginTop: '0.2rem' }}>
            {selectedObject.name || selectedObject.id}
          </div>
          <div style={{ fontSize: '0.68rem', color: '#64748b', fontFamily: 'monospace', marginBottom: '0.6rem' }}>
            ID: {selectedObject.id}
          </div>

          {/* Anchor Coordinates */}
          <div style={{
            backgroundColor: '#0f172a',
            borderRadius: '6px',
            padding: '0.45rem 0.6rem',
            marginBottom: '0.6rem',
            border: '1px solid #1e293b',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <span style={{ fontSize: '0.62rem', color: '#94a3b8', textTransform: 'uppercase' }}>Anchor (m)</span>
            <span style={{ fontSize: '0.72rem', color: '#38bdf8', fontFamily: 'monospace', fontWeight: 600 }}>
              {selectedObject.coordinates || `(${selectedObject.x_m}m, ${selectedObject.y_m}m, ${selectedObject.z_m}m)`}
            </span>
          </div>

          {/* FAN MANIPULATION & GIZMO CONTROLS (If Fan Selected) */}
          {isFanSelected && activeFan && (
            <div style={{
              backgroundColor: '#0c1220',
              borderRadius: '6px',
              padding: '0.6rem',
              marginBottom: '0.75rem',
              border: '1px solid #0284c750'
            }}>
              <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#38bdf8', fontWeight: 700, marginBottom: '0.4rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}><Move3d size={12} /> Fan 3D Manipulation</span>
                <span style={{
                  color: activeFan.status === 'running' ? '#10b981' : (activeFan.status === 'off' ? '#94a3b8' : '#f59e0b'),
                  fontWeight: 700
                }}>
                  ● {activeFan.status.toUpperCase()}
                </span>
              </div>

              {/* Transform Gizmo Mode Selector */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.25rem', marginBottom: '0.5rem' }}>
                {/* 1. Move (Translate) */}
                <button
                  onClick={() => setGizmoMode(gizmoMode === 'translate' ? 'off' : 'translate')}
                  style={gizmoBtnStyle(gizmoMode === 'translate')}
                  title="Move fan along floor plane (pedestal) or wall face (wall fan)"
                >
                  <Move3d size={11} /> Move
                </button>

                {/* 2. Aim (Rotate) - Disabled for fixed wall exhaust fans (Fixes Issue 4) */}
                {isWallExhaust ? (
                  <button
                    disabled
                    style={{ ...gizmoBtnStyle(false), opacity: 0.45, cursor: 'not-allowed' }}
                    title="Wall-mounted exhaust fans are fixed into the wall aperture and cannot be aimed."
                  >
                    <Lock size={10} /> Fixed
                  </button>
                ) : (
                  <button
                    onClick={() => setGizmoMode(gizmoMode === 'rotate' ? 'off' : 'rotate')}
                    style={gizmoBtnStyle(gizmoMode === 'rotate')}
                    title="Aim fan head (Yaw and Pitch rotation)"
                  >
                    <RotateCw size={11} /> Aim
                  </button>
                )}

                {/* 3. Power ON/OFF Toggle - Strictly uses 'running' and 'off' (Fixes Issue 1) */}
                <button
                  onClick={() => {
                    const newStatus = activeFan.status === 'running' ? 'off' : 'running';
                    updateFan(activeFan.id, { status: newStatus });
                  }}
                  style={{
                    ...gizmoBtnStyle(activeFan.status === 'running'),
                    borderColor: activeFan.status === 'running' ? '#10b981' : '#334155',
                    color: activeFan.status === 'running' ? '#34d399' : '#94a3b8'
                  }}
                  title="Toggle Fan Operating Status (running / off)"
                >
                  <Power size={11} /> {activeFan.status === 'running' ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Aiming Sliders (Pedestal Fan Only - Fixes Issue 4) */}
              {!isWallExhaust ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '0.5rem' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', color: '#94a3b8', marginBottom: '0.15rem' }}>
                      <span>Yaw Angle (Heading)</span>
                      <span style={{ color: '#38bdf8', fontFamily: 'monospace' }}>{Math.round(activeFan.rotation_deg_y)}°</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      step="1"
                      value={activeFan.rotation_deg_y}
                      onChange={(e) => updateFan(activeFan.id, { rotation_deg_y: parseFloat(e.target.value) })}
                      style={{ width: '100%', accentColor: '#0284c7', height: '4px' }}
                    />
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', color: '#94a3b8', marginBottom: '0.15rem' }}>
                      <span>Pitch Angle (Down / Up)</span>
                      <span style={{ color: '#38bdf8', fontFamily: 'monospace' }}>{Math.round(activeFan.tilt_deg_x)}°</span>
                    </div>
                    <input
                      type="range"
                      min="-45"
                      max="45"
                      step="1"
                      value={activeFan.tilt_deg_x}
                      onChange={(e) => updateFan(activeFan.id, { tilt_deg_x: parseFloat(e.target.value) })}
                      style={{ width: '100%', accentColor: '#0284c7', height: '4px' }}
                    />
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '0.62rem', color: '#64748b', fontStyle: 'italic', marginBottom: '0.4rem', padding: '0.25rem', backgroundColor: '#0f172a', borderRadius: '4px' }}>
                  Wall exhaust orientation fixed through North wall aperture (0° Yaw, 0° Pitch).
                </div>
              )}

              {/* Separate Calculated Throw vs Room Boundary Reach (Fixes Issue 5 & 6) */}
              {coneParams && (
                <div style={{
                  backgroundColor: '#0f172a',
                  borderRadius: '4px',
                  padding: '0.45rem',
                  border: '1px solid #1e293b',
                  fontSize: '0.65rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                    <span style={{ color: '#94a3b8' }}>Discharge Velocity (v₀):</span>
                    <span style={{ fontWeight: 700, color: '#38bdf8', fontFamily: 'monospace' }}>{coneParams.dischargeVelocityMs} m/s</span>
                  </div>

                  {!coneParams.isExhaust ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                        <span style={{ color: '#94a3b8' }}>Theoretical Free Throw:</span>
                        <span style={{ fontWeight: 700, color: '#94a3b8', fontFamily: 'monospace' }}>{coneParams.theoreticalThrowM} m</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                        <span style={{ color: '#94a3b8' }}>Boundary-Clipped Reach:</span>
                        <span style={{ fontWeight: 700, color: '#10b981', fontFamily: 'monospace' }}>{coneParams.roomBoundaryClippedM} m</span>
                      </div>
                      <div style={{ fontSize: '0.58rem', color: '#f59e0b', marginTop: '0.2rem' }}>
                        {coneParams.boundaryNote}
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                        <span style={{ color: '#94a3b8' }}>Exhaust Inflow Depth:</span>
                        <span style={{ fontWeight: 700, color: '#38bdf8', fontFamily: 'monospace' }}>{coneParams.coneLengthM} m</span>
                      </div>
                      <div style={{ fontSize: '0.58rem', color: '#38bdf8', marginTop: '0.2rem' }}>
                        {coneParams.boundaryNote}
                      </div>
                    </>
                  )}

                  <div style={{ fontSize: '0.55rem', color: '#64748b', marginTop: '0.25rem', borderTop: '1px solid #1e293b', paddingTop: '0.2rem' }}>
                    {coneParams.evidenceBadge}
                  </div>
                </div>
              )}

              {/* Reset to Baseline Button (Fixes Issue 7) */}
              <button
                onClick={() => resetFanToBaseline(activeFan.id)}
                style={{
                  marginTop: '0.5rem',
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem',
                  padding: '0.35rem',
                  borderRadius: '4px',
                  backgroundColor: '#1e293b',
                  border: '1px solid #334155',
                  color: '#cbd5e1',
                  fontSize: '0.65rem',
                  cursor: 'pointer',
                  fontWeight: 600,
                  transition: 'all 0.15s ease'
                }}
                title="Restore this fan to initial approved baseline position and state"
              >
                <RotateCcw size={11} /> Reset Fan to Baseline
              </button>
            </div>
          )}

          {/* Dynamic Engineering Specifications Table */}
          {selectedObject.specs && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {Object.entries(selectedObject.specs).map(([label, value]) => (
                <div
                  key={label}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '0.3rem 0.45rem',
                    backgroundColor: '#0f172a80',
                    borderRadius: '4px',
                    border: '1px solid #1e293b50',
                    fontSize: '0.68rem'
                  }}
                >
                  <span style={{ color: '#94a3b8' }}>{label}</span>
                  <span style={{ fontWeight: 600, color: '#f1f5f9', fontFamily: 'monospace' }}>{value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{
          backgroundColor: '#131b2e',
          border: '1px dashed #334155',
          borderRadius: '8px',
          padding: '0.75rem',
          textAlign: 'center',
          color: '#64748b'
        }}>
          <MousePointer size={18} style={{ margin: '0 auto 0.4rem auto', color: '#38bdf8' }} />
          <div style={{ fontWeight: 600, color: '#cbd5e1' }}>Dynamic Selection Active</div>
          <div style={{ fontSize: '0.65rem', marginTop: '0.2rem' }}>
            Click any machinery, fan, sensor, opening, or workstation in the 3D twin, or select from the quick list below.
          </div>
        </div>
      )}

      {/* SECTION 2: 1-Click Quick Selector (Convenient testing of all scene entities) */}
      <div style={{
        backgroundColor: '#131b2e',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.75rem'
      }}>
        <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748b', fontWeight: 700, marginBottom: '0.5rem' }}>
          Select Entity from Scene
        </div>

        {/* Machinery */}
        <div style={{ marginBottom: '0.5rem' }}>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Box size={11} color="#38bdf8" /> Machinery ({equipment.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            {equipment.map((eq) => (
              <button
                key={eq.id}
                onClick={() => handleSelectEquipment(eq)}
                style={entityBtnStyle(selectedObject?.id === eq.id)}
              >
                <span>{eq.name}</span>
                <span style={{ color: '#f59e0b', fontSize: '0.62rem' }}>{eq.sensible_heat_emission_kw} kW</span>
              </button>
            ))}
          </div>
        </div>

        {/* Fans */}
        <div style={{ marginBottom: '0.5rem' }}>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Wind size={11} color="#0284c7" /> Fans ({fans.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            {fans.map((fan) => (
              <button
                key={fan.id}
                onClick={() => handleSelectFan(fan)}
                style={entityBtnStyle(selectedObject?.id === fan.id)}
              >
                <span>{fan.name}</span>
                <span style={{ color: '#38bdf8', fontSize: '0.62rem' }}>{fan.rated_airflow_cfm} CFM</span>
              </button>
            ))}
          </div>
        </div>

        {/* Sensors */}
        <div style={{ marginBottom: '0.5rem' }}>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Activity size={11} color="#10b981" /> Sensors ({sensors.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            {sensors.map((s) => (
              <button
                key={s.id}
                onClick={() => handleSelectSensor(s)}
                style={entityBtnStyle(selectedObject?.id === s.id)}
              >
                <span>{s.name}</span>
                <span style={{ color: '#10b981', fontSize: '0.62rem' }}>{s.height_zone}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Workstations & Openings */}
        <div>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Users size={11} color="#f59e0b" /> Stations & Apertures
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.25rem' }}>
            {workstations.map((ws) => (
              <button
                key={ws.id}
                onClick={() => handleSelectWorkstation(ws)}
                style={entityBtnStyle(selectedObject?.id === ws.id)}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ws.name.replace('Workstation', 'Stn')}</span>
              </button>
            ))}
            {openings.map((op) => (
              <button
                key={op.id}
                onClick={() => handleSelectOpening(op)}
                style={entityBtnStyle(selectedObject?.id === op.id)}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{op.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SECTION 3: Derived Factory Zone Specifications */}
      <div style={{
        backgroundColor: '#131b2e',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.75rem'
      }}>
        <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748b', fontWeight: 700, marginBottom: '0.5rem' }}>
          Loaded Zone Metrics (JSON Source)
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Floor Area</div>
            <div style={{ fontWeight: 700, color: '#f1f5f9', fontFamily: 'monospace' }}>{floorAreaM2.toFixed(1)} m²</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Air Volume</div>
            <div style={{ fontWeight: 700, color: '#f1f5f9', fontFamily: 'monospace' }}>{dimensions.volume_m3.toLocaleString()} m³</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Sensible Heat</div>
            <div style={{ fontWeight: 700, color: '#f87171', fontFamily: 'monospace' }}>{totalHeatKw.toFixed(1)} kW</div>
          </div>
          <div style={{ backgroundColor: '#0f172a', padding: '0.45rem', borderRadius: '4px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Total Rated Fans</div>
            <div style={{ fontWeight: 700, color: '#38bdf8', fontFamily: 'monospace' }}>{totalFanCfm.toLocaleString()} CFM</div>
          </div>
        </div>
      </div>

      {/* SECTION 4: Coordinate Standard Reference */}
      <div style={{
        backgroundColor: '#131b2e',
        border: '1px solid #1e293b',
        borderRadius: '8px',
        padding: '0.75rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#38bdf8', fontWeight: 600, marginBottom: '0.4rem' }}>
          <Compass size={14} />
          <span>Coordinate Convention</span>
        </div>
        <ul style={{ margin: '0.4rem 0 0 1.1rem', padding: 0, color: '#cbd5e1', fontSize: '0.68rem', lineHeight: '1.5' }}>
          <li><strong style={{ color: '#ef4444' }}>+X</strong>: East / Length (0 → {dimensions.length_m}m)</li>
          <li><strong style={{ color: '#22c55e' }}>+Y</strong>: Up / Height (0 → {dimensions.height_m}m)</li>
          <li><strong style={{ color: '#3b82f6' }}>+Z</strong>: South / Width (0 → {dimensions.width_m}m)</li>
          <li><strong>Origin (0,0,0)</strong>: North-West floor corner</li>
        </ul>
      </div>

      {/* SECTION 5: Navigation Instructions */}
      <div style={{
        marginTop: 'auto',
        backgroundColor: '#0a101d',
        border: '1px dashed #1e293b',
        borderRadius: '6px',
        padding: '0.6rem',
        fontSize: '0.65rem',
        color: '#64748b',
        lineHeight: '1.4'
      }}>
        <div style={{ fontWeight: 600, color: '#94a3b8', marginBottom: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          <Move3d size={12} /> Navigation Controls
        </div>
        <div>• <strong>Left Click + Drag:</strong> Orbit camera around zone</div>
        <div>• <strong>Right Click + Drag:</strong> Pan camera</div>
        <div>• <strong>Scroll Wheel:</strong> Zoom in / out</div>
        <div>• <strong>Click empty space:</strong> Clear selection</div>
      </div>
    </aside>
  );
}

function entityBtnStyle(isSelected) {
  return {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.3rem 0.5rem',
    borderRadius: '4px',
    border: '1px solid',
    borderColor: isSelected ? '#0284c7' : '#1e293b',
    backgroundColor: isSelected ? '#0284c725' : '#0f172a',
    color: isSelected ? '#38bdf8' : '#cbd5e1',
    fontSize: '0.68rem',
    fontWeight: isSelected ? 600 : 500,
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all 0.15s ease'
  };
}

function gizmoBtnStyle(isActive) {
  return {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.25rem',
    padding: '0.3rem',
    borderRadius: '4px',
    border: '1px solid',
    borderColor: isActive ? '#0284c7' : '#334155',
    backgroundColor: isActive ? '#0284c730' : '#1e293b',
    color: isActive ? '#38bdf8' : '#94a3b8',
    fontSize: '0.65rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s ease'
  };
}
