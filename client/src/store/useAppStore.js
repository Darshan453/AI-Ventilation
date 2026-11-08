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
  updateFan: (fanId, updates) => set((state) => {
    const newFans = state.factoryData.fans.map((fan) => {
      if (fan.id === fanId) {
        return { ...fan, ...updates };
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

  // Reset a fan back to approved baseline values
  resetFanToBaseline: (fanId) => set((state) => {
    const baseFan = state.baselineData.fans.find(f => f.id === fanId);
    if (!baseFan) return {};

    const newFans = state.factoryData.fans.map((fan) => {
      if (fan.id === fanId) {
        return JSON.parse(JSON.stringify(baseFan));
      }
      return fan;
    });

    const updatedFactory = { ...state.factoryData, fans: newFans };
    return { factoryData: updatedFactory };
  }),

  // Viewport Layer Toggles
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
  setSelectedObject: (obj) => set({ selectedObject: obj }),

  // Scenario Sandbox State
  activeScenario: 'baseline',
  setActiveScenario: (scenario) => set({ activeScenario: scenario }),
}));
