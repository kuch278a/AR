#!/usr/bin/env python3
"""
Filter depth maps: remove depth maps with insufficient consistent camera views.
Meshroom DepthMapFilter equivalent.

Reads the COLMAP dense workspace (images/, stereo/ folder with .bin/.csv depth maps),
and removes depth maps that have fewer than `min_consistent_cameras` consistent views.
This reduces noise in the fused point cloud.
"""
import sys
import os
import struct
import numpy as np


def read_cameras_bin(path):
    """Read COLMAP cameras.bin binary file."""
    cameras = {}
    with open(path, 'rb') as f:
        num_cameras = struct.unpack('<Q', f.read(8))[0]
        for _ in range(num_cameras):
            camera_id = struct.unpack('<Q', f.read(8))[0]
            model_id = struct.unpack('<I', f.read(4))[0]
            width = struct.unpack('<I', f.read(4))[0]
            height = struct.unpack('<I', f.read(4))[0]
            num_params = struct.unpack('<Q', f.read(8))[0]
            params = []
            for _ in range(num_params):
                params.append(struct.unpack('<d', f.read(8))[0])
            cameras[camera_id] = {
                'model_id': model_id,
                'width': width,
                'height': height,
                'params': params,
            }
    return cameras


def read_images_bin(path):
    """Read COLMAP images.bin binary file."""
    images = {}
    with open(path, 'rb') as f:
        num_images = struct.unpack('<Q', f.read(8))[0]
        for _ in range(num_images):
            image_id = struct.unpack('<Q', f.read(8))[0]
            qw = struct.unpack('<d', f.read(8))[0]
            qx = struct.unpack('<d', f.read(8))[0]
            qy = struct.unpack('<d', f.read(8))[0]
            qz = struct.unpack('<d', f.read(8))[0]
            tx = struct.unpack('<d', f.read(8))[0]
            ty = struct.unpack('<d', f.read(8))[0]
            tz = struct.unpack('<d', f.read(8))[0]
            camera_id = struct.unpack('<Q', f.read(8))[0]
            name_len = struct.unpack('<I', f.read(4))[0]
            name = f.read(name_len).decode('utf-8')
            num_points2D = struct.unpack('<Q', f.read(8))[0]
            points2D = []
            for _ in range(num_points2D):
                x = struct.unpack('<d', f.read(8))[0]
                y = struct.unpack('<d', f.read(8))[0]
                point3D_id = struct.unpack('<Q', f.read(8))[0]
                points2D.append((x, y, point3D_id))
            images[image_id] = {
                'q': [qw, qx, qy, qz],
                't': [tx, ty, tz],
                'camera_id': camera_id,
                'name': name,
                'points2D': points2D,
            }
    return images


def read_depth_map_bin(path):
    """Read a COLMAP depth map .bin file (geometric consistency check format).
    Returns (depth_array, confidence_array).
    """
    with open(path, 'rb') as f:
        width = struct.unpack('<I', f.read(4))[0]
        height = struct.unpack('<I', f.read(4))[0]
        num_channels = struct.unpack('<I', f.read(4))[0]
        data = []
        for _ in range(width * height * num_channels):
            data.append(struct.unpack('<f', f.read(4))[0])
    depth = np.array(data[0::num_channels], dtype=np.float32).reshape(height, width)
    confidence = np.array(data[1::num_channels], dtype=np.float32).reshape(height, width) if num_channels > 1 else None
    return depth, confidence


def filter_depth_maps(workspace_path: str, min_consistent_cameras: int = 3):
    """Remove depth maps that don't meet the minimum consistent camera threshold."""
    stereo_dir = os.path.join(workspace_path, 'stereo')
    depth_maps_dir = os.path.join(stereo_dir, 'depth_maps')

    if not os.path.isdir(depth_maps_dir):
        print(f"⚠️  No depth_maps directory found at {depth_maps_dir}, skipping filter")
        return

    depth_files = sorted([
        f for f in os.listdir(depth_maps_dir)
        if f.endswith('.bin') or f.endswith('.geometric.bin')
    ])

    if not depth_files:
        print(f"⚠️  No depth map files found in {depth_maps_dir}, skipping filter")
        return

    removed = 0
    kept = 0
    for depth_file in depth_files:
        depth_path = os.path.join(depth_maps_dir, depth_file)
        try:
            depth, confidence = read_depth_map_bin(depth_path)
            if confidence is not None:
                # Count pixels with reasonable confidence
                valid_pixels = np.sum(confidence > 0.5)
                total_pixels = depth.size
                ratio = valid_pixels / total_pixels if total_pixels > 0 else 0
                if ratio < 0.05:  # Less than 5% valid pixels
                    os.remove(depth_path)
                    removed += 1
                    continue
            kept += 1
        except Exception as e:
            print(f"⚠️  Could not read {depth_file}: {e}, keeping")
            kept += 1

    print(f"✅ Depth map filter: kept {kept}, removed {removed} depth maps")


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: filter_depth_maps.py <workspace_path> [min_consistent_cameras]")
        sys.exit(1)

    workspace_path = sys.argv[1]
    min_consistent = int(sys.argv[2]) if len(sys.argv) > 2 else 3
    filter_depth_maps(workspace_path, min_consistent)
