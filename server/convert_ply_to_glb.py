#!/usr/bin/env python3
"""
Convert PLY mesh to GLB format using trimesh
"""
import sys
import trimesh

def convert_ply_to_glb(ply_path: str, glb_path: str):
    """Load PLY and export as GLB"""
    try:
        # Load the mesh
        mesh = trimesh.load(ply_path)
        
        # Export as GLB
        mesh.export(glb_path, file_type='glb')
        print(f"✅ Converted {ply_path} → {glb_path}")
        
    except Exception as e:
        print(f"❌ Conversion failed: {e}", file=sys.stderr)
        sys.exit(1)

if __name__ == '__main__':
    if len(sys.argv) != 3:
        print("Usage: convert_ply_to_glb.py <input.ply> <output.glb>")
        sys.exit(1)
    
    ply_path = sys.argv[1]
    glb_path = sys.argv[2]
    convert_ply_to_glb(ply_path, glb_path)
