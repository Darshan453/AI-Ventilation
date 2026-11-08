import { create } from 'zustand';
import { loadDefaultFactory, loadFactoryFromJSON } from '../services/factoryDataLoader';

const initialFactory = loadDefaultFactory();

export const useAppStore = create((set, get) => ({
  // Active Module View
  activeView: 'factory',
  setActiveView: (view) => set({ activeView: view }),

  // Engineering Factory Data Model (Single Source of Truth)
  factoryData: initialFactory,
  factoryLoadError: null,
  setFactoryData: (newData) => set({ factoryData: newData, factoryLoadError: null, selectedObject: null }),
  setFactoryLoadError: (error) => set({ factoryLoadError: error }),

  loadFactoryJSON: (jsonInput) => {
    const result = loadFactoryFromJSON(jsonInput);
    if (result.success) {
      set({ factoryData: result.data, factoryLoadError: null, selectedObject: null });
      return true;
    } else {
      set({ factoryLoadError: result.errors.join('; ') });
      return false;
    }
  },

  // Viewport Layer Toggles (All controls directly drive the 3D scene)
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

  // Scenario Sandbox
  activeScenario: 'baseline',
  setActiveScenario: (scenario) => set({ activeScenario: scenario }),
}));
