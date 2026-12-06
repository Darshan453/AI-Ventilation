"""Parametric machine library.

Every machine in a twin is generated from these archetypes; nothing is
downloaded. The row is the provenance record shown in the asset panel.
"""

LIBRARY: list[dict] = [
    {"id": "tank", "name": "Storage / process tank", "geometry": "cylinder shell, dished top, ring stiffeners"},
    {"id": "reactor", "name": "Reactor", "geometry": "jacketed vessel, top drive, nozzles"},
    {"id": "boiler", "name": "Boiler", "geometry": "box casing, burner front, flue stack"},
    {"id": "furnace", "name": "Furnace", "geometry": "arched shell, side doors, exhaust hood"},
    {"id": "chimney", "name": "Chimney", "geometry": "tapered stack, base plinth, ladder rail"},
    {"id": "cooling_tower", "name": "Cooling tower", "geometry": "hyperboloid shell, basin, fan deck"},
    {"id": "clarifier", "name": "Clarifier", "geometry": "circular basin, bridge, central well"},
    {"id": "scrubber", "name": "Scrubber", "geometry": "vertical column, packed section, nozzle ring"},
    {"id": "bag_filter", "name": "Bag filter", "geometry": "rectangular housing, hopper, access doors"},
    {"id": "cyclone", "name": "Cyclone", "geometry": "conical body, tangential inlet, vortex finder"},
    {"id": "dryer", "name": "Dryer", "geometry": "rotating drum, drive ring, feed hood"},
    {"id": "centrifuge", "name": "Centrifuge", "geometry": "bowl casing, drive motor, skid frame"},
    {"id": "filter_press", "name": "Filter press", "geometry": "plate stack, hydraulic ram, drip tray"},
    {"id": "pump", "name": "Pump", "geometry": "volute casing, motor, base plate"},
    {"id": "fan", "name": "Fan / blower", "geometry": "scroll housing, impeller hub, duct stub"},
    {"id": "chiller", "name": "Chiller", "geometry": "packaged unit, condenser coils, control panel"},
    {"id": "transformer", "name": "Transformer", "geometry": "oil tank, radiator fins, bushings"},
    {"id": "generator", "name": "Generator set", "geometry": "engine block, alternator, skid base"},
    {"id": "panel", "name": "Electrical panel", "geometry": "cabinet, door seam, cable entry"},
    {"id": "platform", "name": "Loading platform", "geometry": "deck slab, edge beam, kerb"},
    {"id": "cold_room", "name": "Cold room", "geometry": "insulated envelope, door, condenser box"},
    {"id": "machine", "name": "Process machine", "geometry": "generic skid, guards, control column"},
    {"id": "rack", "name": "Storage rack", "geometry": "uprights, beams, shelf decks"},
    {"id": "conveyor", "name": "Conveyor", "geometry": "belt frame, legs, drive unit"},
    {"id": "pallet", "name": "Pallet", "geometry": "deck boards, blocks"},
    {"id": "workbench", "name": "Workbench", "geometry": "top, legs, under-shelf"},
]

SOURCE = "VentTwin parametric library"
LICENSE = "In-house generated geometry (no external models or textures)"
