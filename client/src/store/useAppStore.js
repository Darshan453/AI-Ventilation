import { create } from 'zustand';
import { loadDefaultFactory, loadFactoryFromJSON } from '../services/factoryDataLoader';

const initialFactory = loadDefaultFactory();

export const useAppStore = create((set, get) => ({
  // Active Module View
  activeView: 'ventilation',
  setActiveView: (view) => set({ activeView: view }),

  // Engineering Factory Data Model (Single Source of Truth)
  factoryData: initialFactory,
  // Immutable baseline copy for comparison diff and reset
  baselineData: JSON.parse(JSON.stringify(initialFactory)),
  factoryLoadError: null,

  setFactoryData: (newData) => set({
    factoryData: newData,
    baselineData: JSON.parse(JSON.stringify(newData)),
    factoryLoadError: null,
    selectedObject: null
  }),

  setFactoryLoadError: (error) => set({ factoryLoadError: error }),

  loadFactoryJSON: (jsonInput) => {
    const result = loadFactoryFromJSON(jsonInput);
    if (result.success) {
      set({
        factoryData: result.data,
        baselineData: JSON.parse(JSON.stringify(result.data)),
        factoryLoadError: null,
        selectedObject: null
      });
      return true;
    } else {
      set({ factoryLoadError: result.errors.join('; ') });
      return false;
    }
  },

  // Fan Manipulation & Transform Gizmo
  gizmoMode: 'off', // 'off' | 'translate' | 'rotate'
  setGizmoMode: (mode) => set({ gizmoMode: mode }),
  isGizmoDragging: false,
  setIsGizmoDragging: (isDragging) => set({ isGizmoDragging: isDragging }),

  // Airflow Cones Display Toggle
  showAirflowCones: true,
  setShowAirflowCones: (val) => set((s) => ({
    showAirflowCones: typeof val === 'function' ? val(s.showAirflowCones) : val
  })),

  // Real-time Fan update (position, rotation, status, CFM)
  // Schema strictly enforces: ["running", "idle", "maintenance", "off"]
  updateFan: (fanId, updates) => set((state) => {
    // Sanitize status to ensure schema compliance (Fixes Issue 1)
    const sanitizedUpdates = { ...updates };
    if (sanitizedUpdates.status === 'stopped') {
      sanitizedUpdates.status = 'off';
    }

    const newFans = state.factoryData.fans.map((fan) => {
      if (fan.id === fanId) {
        return { ...fan, ...sanitizedUpdates };
      }
      return fan;
    });

    const updatedFactory = {
      ...state.factoryData,
      fans: newFans
    };

    // Also update selectedObject if currently selected fan
    let updatedSelected = state.selectedObject;
    if (state.selectedObject?.id === fanId) {
      const activeFan = newFans.find(f => f.id === fanId);
      updatedSelected = {
        ...activeFan,
        objectCategory: 'Ventilation Fan Equipment',
        coordinates: `(${activeFan.x_m.toFixed(2)}m, ${activeFan.y_m.toFixed(2)}m, ${activeFan.z_m.toFixed(2)}m)`,
        specs: {
          'Fan Type': activeFan.type.toUpperCase().replace('_', ' '),
          'Rated Airflow': `${activeFan.rated_airflow_cfm?.toLocaleString()} CFM`,
          'Rated Power': `${activeFan.rated_power_kw} kW`,
          'Operating Speed': `${activeFan.current_speed_rpm || 0} RPM`,
          'Orientation': `Yaw: ${Math.round(activeFan.rotation_deg_y)}°, Pitch: ${Math.round(activeFan.tilt_deg_x)}°`,
          'Operating Status': activeFan.status.toUpperCase()
        }
      };
    }

    return {
      factoryData: updatedFactory,
      selectedObject: updatedSelected,
      activeScenario: 'custom_scenario'
    };
  }),

  // Reset a fan back to approved baseline values (Fixes Issue 7)
  resetFanToBaseline: (fanId) => set((state) => {
    const baseFan = state.baselineData.fans.find(f => f.id === fanId);
    if (!baseFan) return {};

    const restoredFan = JSON.parse(JSON.stringify(baseFan));

    const newFans = state.factoryData.fans.map((fan) => {
      if (fan.id === fanId) {
        return restoredFan;
      }
      return fan;
    });

    const updatedFactory = { ...state.factoryData, fans: newFans };

    // Refresh selectedObject with the baseline fan's restored parameters
    let updatedSelected = state.selectedObject;
    if (state.selectedObject?.id === fanId) {
      updatedSelected = {
        ...restoredFan,
        objectCategory: 'Ventilation Fan Equipment',
        coordinates: `(${restoredFan.x_m.toFixed(2)}m, ${restoredFan.y_m.toFixed(2)}m, ${restoredFan.z_m.toFixed(2)}m)`,
        specs: {
          'Fan Type': restoredFan.type.toUpperCase().replace('_', ' '),
          'Rated Airflow': `${restoredFan.rated_airflow_cfm?.toLocaleString()} CFM`,
          'Rated Power': `${restoredFan.rated_power_kw} kW`,
          'Operating Speed': `${restoredFan.current_speed_rpm || 0} RPM`,
          'Orientation': `Yaw: ${Math.round(restoredFan.rotation_deg_y)}°, Pitch: ${Math.round(restoredFan.tilt_deg_x)}°`,
          'Operating Status': restoredFan.status.toUpperCase()
        }
      };
    }

    // Check if all fans are back to baseline
    const allBaseline = newFans.every((f) => {
      const b = state.baselineData.fans.find(bf => bf.id === f.id);
      return b &&
        Math.abs(b.x_m - f.x_m) < 0.01 &&
        Math.abs(b.y_m - f.y_m) < 0.01 &&
        Math.abs(b.z_m - f.z_m) < 0.01 &&
        Math.abs(b.rotation_deg_y - f.rotation_deg_y) < 0.1 &&
        Math.abs(b.tilt_deg_x - f.tilt_deg_x) < 0.1 &&
        b.status === f.status;
    });

    return {
      factoryData: updatedFactory,
      selectedObject: updatedSelected,
      gizmoMode: 'off',
      activeScenario: allBaseline ? 'baseline' : 'custom_scenario'
    };
  }),

  // Reset entire factory layout back to approved baseline
  resetAllToBaseline: () => set((state) => {
    const baselineCopy = JSON.parse(JSON.stringify(state.baselineData));
    let updatedSelected = null;
    if (state.selectedObject) {
      const restoredItem = baselineCopy.fans.find(f => f.id === state.selectedObject.id);
      if (restoredItem) {
        updatedSelected = {
          ...restoredItem,
          objectCategory: 'Ventilation Fan Equipment',
          coordinates: `(${restoredItem.x_m.toFixed(2)}m, ${restoredItem.y_m.toFixed(2)}m, ${restoredItem.z_m.toFixed(2)}m)`,
          specs: {
            'Fan Type': restoredItem.type.toUpperCase().replace('_', ' '),
            'Rated Airflow': `${restoredItem.rated_airflow_cfm?.toLocaleString()} CFM`,
            'Rated Power': `${restoredItem.rated_power_kw} kW`,
            'Operating Speed': `${restoredItem.current_speed_rpm || 0} RPM`,
            'Orientation': `Yaw: ${Math.round(restoredItem.rotation_deg_y)}°, Pitch: ${Math.round(restoredItem.tilt_deg_x)}°`,
            'Operating Status': restoredItem.status.toUpperCase()
          }
        };
      }
    }

    return {
      factoryData: baselineCopy,
      selectedObject: updatedSelected,
      gizmoMode: 'off',
      activeScenario: 'baseline'
    };
  }),

  // Scenario Sandbox State & Diff Modal
  activeScenario: 'baseline',
  setActiveScenario: (scenario) => set({ activeScenario: scenario }),
  isDiffModalOpen: false,
  setIsDiffModalOpen: (open) => set({ isDiffModalOpen: open }),
  showGhostBaseline: true,
  setShowGhostBaseline: (val) => set((s) => ({
    showGhostBaseline: typeof val === 'function' ? val(s.showGhostBaseline) : val
  })),
  showCeiling: false,
  setShowCeiling: (val) => set((s) => ({ showCeiling: typeof val === 'function' ? val(s.showCeiling) : val })),

  wallDisplayMode: 'cutaway', // 'cutaway' | 'full' | 'wireframe' | 'hidden'
  setWallDisplayMode: (mode) => set({ wallDisplayMode: mode }),

  showEquipment: true,
  setShowEquipment: (val) => set((s) => ({ showEquipment: typeof val === 'function' ? val(s.showEquipment) : val })),

  showFans: true,
  setShowFans: (val) => set((s) => ({ showFans: typeof val === 'function' ? val(s.showFans) : val })),

  showSensors: true,
  setShowSensors: (val) => set((s) => ({ showSensors: typeof val === 'function' ? val(s.showSensors) : val })),

  showWorkstations: true,
  setShowWorkstations: (val) => set((s) => ({ showWorkstations: typeof val === 'function' ? val(s.showWorkstations) : val })),

  showAxes: true,
  setShowAxes: (val) => set((s) => ({ showAxes: typeof val === 'function' ? val(s.showAxes) : val })),

  showGrid: true,
  setShowGrid: (val) => set((s) => ({ showGrid: typeof val === 'function' ? val(s.showGrid) : val })),

  showTrusses: true,
  setShowTrusses: (val) => set((s) => ({ showTrusses: typeof val === 'function' ? val(s.showTrusses) : val })),

  // Camera Actions
  cameraFitTrigger: 0,
  fitFactoryToViewport: () => set((s) => ({ cameraFitTrigger: s.cameraFitTrigger + 1 })),

  // Object Inspection & Selection
  selectedObject: null,
  setSelectedObject: (obj) => set({ selectedObject: obj })
}));
