import React, { useMemo } from 'react';
import {
  X,
  Zap,
  Activity,
  Shield,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Move,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  Minus
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { computeScenarioDiff, SHIFT_HOURS } from '../utils/scenarioDiff';

export default function ScenarioDiffModal() {
  const isDiffModalOpen = useAppStore((state) => state.isDiffModalOpen);
  const setIsDiffModalOpen = useAppStore((state) => state.setIsDiffModalOpen);
  const baselineData = useAppStore((state) => state.baselineData);
  const factoryData = useAppStore((state) => state.factoryData);
  const activeScenario = useAppStore((state) => state.activeScenario);
  const resetAllToBaseline = useAppStore((state) => state.resetAllToBaseline);

  const diff = useMemo(() => {
    return computeScenarioDiff(baselineData, factoryData);
  }, [baselineData, factoryData]);

  if (!isDiffModalOpen) return null;

  const isPowerSaved = diff?.deltaPowerKw < 0;
  const isPowerIncreased = diff?.deltaPowerKw > 0;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(5, 10, 20, 0.85)',
        backdropFilter: 'blur(6px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem'
      }}
      onClick={() => setIsDiffModalOpen(false)}
    >
      <div
        style={{
          backgroundColor: '#0c1220',
          border: '1px solid #1e293b',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '860px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.75)',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid #1e293b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#0f172a'
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Activity size={20} color="#38bdf8" />
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#f8fafc' }}>
                Baseline vs Proposed Scenario Analysis
              </h2>
            </div>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: '#94a3b8' }}>
              Engineering comparison: active load, 8-hour shift energy, fan relocations, and worker coverage
            </p>
          </div>
          <button
            onClick={() => setIsDiffModalOpen(false)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748b',
              cursor: 'pointer',
              padding: '0.25rem',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Strict Evidence Standard Banner */}
        <div
          style={{
            padding: '0.6rem 1.5rem',
            backgroundColor: '#1e1b12',
            borderBottom: '1px solid #451a03',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem'
          }}
        >
          <Shield size={14} color="#f59e0b" />
          <span style={{ fontSize: '0.72rem', color: '#fbbf24', fontWeight: 600 }}>
            {diff?.evidenceBadge || '[Calculated: Fan Geometry & Rated Motor Power Diff - Not CFD]'}
          </span>
          <span style={{ fontSize: '0.68rem', color: '#92400e', marginLeft: 'auto' }}>
            No unvalidated thermal or CFD flow claims
          </span>
        </div>

        {/* Scrollable Content Body */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* KPI Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
            {/* Active Electrical Load */}
            <div
              style={{
                backgroundColor: '#111827',
                border: '1px solid #1f2937',
                borderRadius: '8px',
                padding: '1rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', color: '#9ca3af', fontWeight: 600 }}>Active Fan Load</span>
                <Zap size={16} color="#eab308" />
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.4rem', fontWeight: 700, color: '#f9fafb' }}>
                  {diff?.scenPowerKw} kW
                </span>
                <span style={{ fontSize: '0.75rem', color: '#6b7280' }}>
                  (Base: {diff?.basePowerKw} kW)
                </span>
              </div>
              <div style={{ marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem' }}>
                {isPowerSaved ? (
                  <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '0.2rem', fontWeight: 600 }}>
                    <TrendingDown size={14} /> {diff?.deltaPowerKw} kW ({Math.round((diff?.deltaPowerKw / (diff?.basePowerKw || 1)) * 100)}%)
                  </span>
                ) : isPowerIncreased ? (
                  <span style={{ color: '#f87171', display: 'flex', alignItems: 'center', gap: '0.2rem', fontWeight: 600 }}>
                    <TrendingUp size={14} /> +{diff?.deltaPowerKw} kW
                  </span>
                ) : (
                  <span style={{ color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                    <Minus size={14} /> 0.00 kW (Unchanged)
                  </span>
                )}
              </div>
            </div>

            {/* 8-Hour Shift Energy */}
            <div
              style={{
                backgroundColor: '#111827',
                border: '1px solid #1f2937',
                borderRadius: '8px',
                padding: '1rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', color: '#9ca3af', fontWeight: 600 }}>8-Hr Shift Energy</span>
                <Activity size={16} color="#38bdf8" />
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.4rem', fontWeight: 700, color: '#f9fafb' }}>
                  {diff?.scenEnergyKwh} kWh
                </span>
                <span style={{ fontSize: '0.75rem', color: '#6b7280' }}>
                  (Base: {diff?.baseEnergyKwh} kWh)
                </span>
              </div>
              <div style={{ marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem' }}>
                {diff?.deltaEnergyKwh < 0 ? (
                  <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '0.2rem', fontWeight: 600 }}>
                    <TrendingDown size={14} /> {diff?.deltaEnergyKwh} kWh / shift
                  </span>
                ) : diff?.deltaEnergyKwh > 0 ? (
                  <span style={{ color: '#f87171', display: 'flex', alignItems: 'center', gap: '0.2rem', fontWeight: 600 }}>
                    <TrendingUp size={14} /> +{diff?.deltaEnergyKwh} kWh / shift
                  </span>
                ) : (
                  <span style={{ color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                    <Minus size={14} /> 0.00 kWh (Unchanged)
                  </span>
                )}
              </div>
            </div>

            {/* Scenario State */}
            <div
              style={{
                backgroundColor: '#111827',
                border: '1px solid #1f2937',
                borderRadius: '8px',
                padding: '1rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', color: '#9ca3af', fontWeight: 600 }}>Scenario Status</span>
                <Shield size={16} color="#a855f7" />
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, color: activeScenario === 'baseline' ? '#34d399' : '#38bdf8', textTransform: 'capitalize' }}>
                {activeScenario === 'baseline' ? 'Approved Baseline' : 'Custom Sandbox'}
              </div>
              <div style={{ marginTop: '0.5rem', fontSize: '0.72rem', color: '#6b7280' }}>
                {activeScenario === 'baseline'
                  ? 'Layout matches engineering baseline exactly.'
                  : 'Modifications detected. Ghost markers visible in 3D.'}
              </div>
            </div>
          </div>

          {/* Fan Equipment Changes Table */}
          <div style={{ backgroundColor: '#111827', border: '1px solid #1f2937', borderRadius: '8px', overflow: 'hidden' }}>
            <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #1f2937', backgroundColor: '#0f172a', fontWeight: 600, fontSize: '0.8rem', color: '#e2e8f0' }}>
              Ventilation Equipment Modifications
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #1f2937', color: '#64748b', backgroundColor: '#0c1220' }}>
                  <th style={{ padding: '0.6rem 1rem' }}>Fan Name</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Operating Status</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Displacement (m)</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Aiming (Yaw / Pitch)</th>
                  <th style={{ padding: '0.6rem 1rem' }}>Classification</th>
                </tr>
              </thead>
              <tbody>
                {diff?.fanDiffs.map((fan) => {
                  return (
                    <tr key={fan.id} style={{ borderBottom: '1px solid #1f293788' }}>
                      <td style={{ padding: '0.65rem 1rem', color: '#f1f5f9', fontWeight: 500 }}>
                        {fan.name}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>
                        {fan.isStatusChanged ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <span style={{ color: '#94a3b8' }}>{fan.baseStatus}</span>
                            <ArrowRight size={12} color="#64748b" />
                            <span style={{ color: fan.scenStatus === 'running' ? '#34d399' : '#f87171', fontWeight: 600 }}>
                              {fan.scenStatus.toUpperCase()}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: fan.baseStatus === 'running' ? '#34d399' : '#64748b' }}>
                            {fan.baseStatus.toUpperCase()}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', color: fan.isMoved ? '#38bdf8' : '#64748b' }}>
                        {fan.isMoved ? `Δ ${fan.distMovedM} m` : '0.00 m (Static)'}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', color: fan.isRotated ? '#38bdf8' : '#64748b' }}>
                        {fan.isRotated ? `Δ Yaw: ${fan.yawDeltaDeg}°, Δ Pitch: ${fan.pitchDeltaDeg}°` : 'Unchanged'}
                      </td>
                      <td style={{ padding: '0.65rem 1rem' }}>
                        {fan.type === 'added' ? (
                          <span style={{ backgroundColor: '#064e3b', color: '#34d399', padding: '2px 8px', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 600 }}>
                            Added
                          </span>
                        ) : fan.isMoved || fan.isRotated || fan.isStatusChanged ? (
                          <span style={{ backgroundColor: '#082f49', color: '#38bdf8', padding: '2px 8px', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 600 }}>
                            Modified
                          </span>
                        ) : (
                          <span style={{ backgroundColor: '#1e293b', color: '#64748b', padding: '2px 8px', borderRadius: '4px', fontSize: '0.68rem' }}>
                            Baseline Match
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Workstation Airflow Reach Table */}
          <div style={{ backgroundColor: '#111827', border: '1px solid #1f2937', borderRadius: '8px', overflow: 'hidden' }}>
            <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #1f2937', backgroundColor: '#0f172a', fontWeight: 600, fontSize: '0.8rem', color: '#e2e8f0' }}>
              Worker Station Airflow Jet Coverage ($v \ge 0.5\,\text{m/s}$)
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #1f2937', color: '#64748b', backgroundColor: '#0c1220' }}>
                  <th style={{ padding: '0.6rem 1rem' }}>Station</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Coordinates</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Occupancy</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Baseline Jet</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Scenario Jet</th>
                  <th style={{ padding: '0.6rem 1rem' }}>Impact</th>
                </tr>
              </thead>
              <tbody>
                {diff?.workstationCoverage.map((ws) => {
                  return (
                    <tr key={ws.id} style={{ borderBottom: '1px solid #1f293788' }}>
                      <td style={{ padding: '0.65rem 1rem', color: '#f1f5f9', fontWeight: 500 }}>
                        {ws.name}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', color: '#64748b' }}>
                        {ws.coords}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', color: '#94a3b8', textTransform: 'capitalize' }}>
                        {ws.occupancy}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>
                        {ws.baselineCovered ? (
                          <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                            <CheckCircle2 size={12} /> Covered
                          </span>
                        ) : (
                          <span style={{ color: '#64748b' }}>No direct jet</span>
                        )}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>
                        {ws.scenarioCovered ? (
                          <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                            <CheckCircle2 size={12} /> Covered
                          </span>
                        ) : (
                          <span style={{ color: '#64748b' }}>No direct jet</span>
                        )}
                      </td>
                      <td style={{ padding: '0.65rem 1rem' }}>
                        {ws.improved ? (
                          <span style={{ backgroundColor: '#064e3b', color: '#34d399', padding: '2px 8px', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 600 }}>
                            + Coverage Gained
                          </span>
                        ) : ws.lost ? (
                          <span style={{ backgroundColor: '#450a0a', color: '#f87171', padding: '2px 8px', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 600 }}>
                            - Coverage Lost
                          </span>
                        ) : (
                          <span style={{ color: '#64748b', fontSize: '0.68rem' }}>
                            Maintained
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid #1e293b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#0c1220'
          }}
        >
          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
            Shift duration: {SHIFT_HOURS} hours • Origin: NW Floor Corner (0,0,0)
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              onClick={() => {
                resetAllToBaseline();
                setIsDiffModalOpen(false);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.45rem 0.85rem',
                backgroundColor: '#1e293b',
                color: '#cbd5e1',
                border: '1px solid #334155',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <RotateCcw size={14} />
              Reset All to Baseline
            </button>
            <button
              onClick={() => setIsDiffModalOpen(false)}
              style={{
                padding: '0.45rem 1.1rem',
                backgroundColor: '#0284c7',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

