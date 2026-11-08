import React, { useMemo } from 'react';
import { useAppStore } from '../store/useAppStore';
import { generateWallSegments, generateStructuralColumns, generateRoofTrusses } from '../utils/factoryGeometry';

/**
 * FactoryStructure renders the physical building shell:
 * - Floor with exact dimensions (L x W)
 * - Segmented walls with true geometric gaps for openings
 * - Structural perimeter columns
 * - Roof trusses at clear ceiling height (Y = H)
 * - Optional ceiling slab
 */
export default function FactoryStructure() {
  const factoryData = useAppStore((state) => state.factoryData);
  const wallDisplayMode = useAppStore((state) => state.wallDisplayMode);
  const showCeiling = useAppStore((state) => state.showCeiling);
  const showTrusses = useAppStore((state) => state.showTrusses);

  const dimensions = factoryData?.dimensions || { length_m: 24, width_m: 14, height_m: 6.5 };
  const openings = factoryData?.openings || [];
  const { length_m: L, width_m: W, height_m: H } = dimensions;

  // Generate wall segments with actual physical gaps
  const wallSegments = useMemo(() => {
    if (wallDisplayMode === 'hidden') return [];

    // In cutaway mode: North and West walls (back) are full height with openings.
    // South and East walls (front) are cut down to knee height (1m) so the interior is clearly visible.
    const isCutaway = wallDisplayMode === 'cutaway';

    const northSegs = generateWallSegments('north', dimensions, openings, false);
    const southSegs = generateWallSegments('south', dimensions, openings, isCutaway);
    const westSegs = generateWallSegments('west', dimensions, openings, false);
    const eastSegs = generateWallSegments('east', dimensions, openings, isCutaway);

    return [...northSegs, ...southSegs, ...westSegs, ...eastSegs];
  }, [dimensions, openings, wallDisplayMode]);

  // Structural columns and trusses
  const columns = useMemo(() => generateStructuralColumns(dimensions, 6.0), [dimensions]);
  const trusses = useMemo(() => generateRoofTrusses(dimensions, 6.0), [dimensions]);

  const isWireframe = wallDisplayMode === 'wireframe';

  return (
    <group name="factory_structural_shell">
      {/* 1. Industrial Epoxy/Concrete Floor */}
      <mesh
        position={[L / 2, -0.01, W / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[L, W]} />
        <meshStandardMaterial
          color="#111827"
          roughness={0.7}
          metalness={0.2}
          wireframe={isWireframe}
        />
      </mesh>

      {/* Floor Perimeter Boundary Line */}
      <mesh position={[L / 2, 0.005, W / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[L + 0.05, W + 0.05]} />
        <meshBasicMaterial color="#0284c7" wireframe={true} />
      </mesh>

      {/* 2. Wall Segments (with actual opening gaps) */}
      {wallSegments.map((seg) => (
        <mesh
          key={seg.id}
          position={seg.position}
          castShadow
          receiveShadow
        >
          <boxGeometry args={seg.size} />
          <meshStandardMaterial
            color="#1e293b"
            roughness={0.8}
            metalness={0.1}
            wireframe={isWireframe}
          />
        </mesh>
      ))}

      {/* 3. Structural Columns */}
      {columns.map((col) => (
        <mesh
          key={col.id}
          position={col.position}
          castShadow
          receiveShadow
        >
          <boxGeometry args={col.size} />
          <meshStandardMaterial
            color="#334155"
            roughness={0.5}
            metalness={0.5}
            wireframe={isWireframe}
          />
        </mesh>
      ))}

      {/* 4. Structural Roof Trusses at Y = H */}
      {showTrusses && trusses.map((truss) => (
        <mesh
          key={truss.id}
          position={truss.position}
          castShadow
        >
          <boxGeometry args={truss.size} />
          <meshStandardMaterial
            color="#475569"
            roughness={0.4}
            metalness={0.6}
            wireframe={isWireframe}
          />
        </mesh>
      ))}

      {/* 5. Optional Ceiling Slab */}
      {showCeiling && (
        <mesh
          position={[L / 2, H, W / 2]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <planeGeometry args={[L, W]} />
          <meshStandardMaterial
            color="#0f172a"
            roughness={0.9}
            metalness={0.1}
            side={2} // THREE.DoubleSide
            wireframe={isWireframe}
          />
        </mesh>
      )}
    </group>
  );
}

