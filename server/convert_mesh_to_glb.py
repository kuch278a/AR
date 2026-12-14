#!/usr/bin/env python3
"""
Convert mesh (PLY or textured) to GLB format using trimesh.
Supports:
- Plain PLY meshes (untextured)
- Textured PLY/OBJ meshes with associated texture files
"""
import sys
import os
import glob
import trimesh
import numpy as np


def convert_mesh_to_glb(mesh_path: str, glb_path: str):
    """Load mesh and export as GLB, preserving textures when available."""
    try:
        mesh = trimesh.load(mesh_path)

        # If the mesh has visual information (textures/colors), try to preserve it
        if hasattr(mesh, 'visual') and mesh.visual is not None:
            # trimesh will include vertex colors and texture UVs in GLB export
            pass

        mesh.export(glb_path, file_type='glb')
        print(f"✅ Converted {mesh_path} → {glb_path}")

    except Exception as e:
        print(f"❌ Conversion failed: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print("Usage: convert_mesh_to_glb.py <input.mesh> <output.glb>")
        sys.exit(1)

    mesh_path = sys.argv[1]
    glb_path = sys.argv[2]
    convert_mesh_to_glb(mesh_path, glb_path)
