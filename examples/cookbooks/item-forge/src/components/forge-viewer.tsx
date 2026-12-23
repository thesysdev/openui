"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Material, WebGLRenderer, WebGLRenderTarget } from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { bobShaderPixels, boxProjectedUvs, readBobShader } from "../lib/bob-shader";
import { ForgeImage } from "./forge-image";

export function ForgeViewer(props: { url: string; fallbackUrl: string; name: string }): ReactNode {
  const { url, fallbackUrl, name } = props;
  const [supported, setSupported] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFailed(false);
    const canvas = document.createElement("canvas");
    const ok = Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
    setSupported(ok);
  }, [url]);

  useEffect(() => {
    if (supported !== true || failed) return;
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let rafId = 0;
    let renderer: WebGLRenderer | undefined;
    let controls: OrbitControls | undefined;
    let envTarget: WebGLRenderTarget | undefined;
    const textures: { dispose: () => void }[] = [];

    const setup = async () => {
      try {
        const [THREE, { GLTFLoader }, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/loaders/GLTFLoader.js"),
          import("three/examples/jsm/controls/OrbitControls.js"),
          import("three/examples/jsm/environments/RoomEnvironment.js"),
        ]);
        if (cancelled) return;

        const width = Math.max(container.clientWidth, 320);
        const height = Math.max(container.clientHeight, 320);
        const nextRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        nextRenderer.setSize(width, height);
        nextRenderer.toneMapping = THREE.ACESFilmicToneMapping;
        nextRenderer.toneMappingExposure = 1.0;
        renderer = nextRenderer;

        const scene = new THREE.Scene();
        // Studio environment so glass-like materials (transmission, ior) have light to refract.
        const pmrem = new THREE.PMREMGenerator(nextRenderer);
        envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envTarget.texture;
        pmrem.dispose();

        const camera = new THREE.PerspectiveCamera(35, width / height, 0.01, 100);
        scene.add(new THREE.AmbientLight(0xffffff, 0.6));
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
        keyLight.position.set(3, 5, 4);
        scene.add(keyLight);
        const rimLight = new THREE.DirectionalLight(0xffffff, 0.8);
        rimLight.position.set(-4, 2, -3);
        scene.add(rimLight);

        const loader = new GLTFLoader();
        loader.load(
          url,
          (gltf) => {
            if (cancelled) return;
            scene.add(gltf.scene);
            applyBobShaders(THREE, gltf.scene, textures);

            const box = new THREE.Box3().setFromObject(gltf.scene);
            const center = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3());
            const radius = Math.max(size.x, size.y, size.z, 0.01) / 2;
            camera.position.copy(center).add(new THREE.Vector3(1.6, 1.2, 2.0).multiplyScalar(radius));
            camera.lookAt(center);

            controls = new OrbitControls(camera, nextRenderer.domElement);
            controls.enableDamping = true;
            controls.target.copy(center);
            controls.update();

            container.appendChild(nextRenderer.domElement);

            const frame = () => {
              if (cancelled) return;
              rafId = requestAnimationFrame(frame);
              controls?.update();
              nextRenderer.render(scene, camera);
            };
            frame();
          },
          undefined,
          () => {
            if (!cancelled) setFailed(true);
          },
        );
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void setup();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      controls?.dispose();
      for (const texture of textures) texture.dispose();
      envTarget?.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, [url, supported, failed]);

  if (supported !== true || failed) {
    return (
      <ForgeImage
        src={fallbackUrl}
        alt={`Preview of ${name}`}
        className="forge-viewer-fallback"
      />
    );
  }

  return <div ref={containerRef} className="forge-viewer" aria-label={`3D view of ${name}`} />;
}

function applyBobShaders(
  THREE: typeof import("three"),
  root: import("three").Object3D,
  textures: { dispose: () => void }[],
): void {
  const swapped = new Map<Material, import("three").MeshStandardMaterial>();

  root.traverse((object) => {
    if (!(object as import("three").Mesh).isMesh) return;
    const mesh = object as import("three").Mesh;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const replaced = materials.map((material) => {
      if (!material) return material;
      const info = readBobShader(material.userData);
      if (!info) return material;
      let standard = swapped.get(material);
      if (!standard) {
        const source = material as import("three").MeshStandardMaterial;
        standard = source.clone();
        const data = new THREE.DataTexture(
          bobShaderPixels(info, 128),
          128,
          128,
          THREE.RGBAFormat,
        );
        data.wrapS = THREE.RepeatWrapping;
        data.wrapT = THREE.RepeatWrapping;
        data.colorSpace = THREE.SRGBColorSpace;
        data.repeat.set(info.scale, info.scale);
        data.needsUpdate = true;
        standard.map = data;
        standard.color.setRGB(1, 1, 1);
        standard.needsUpdate = true;
        textures.push(data);
        swapped.set(material, standard);
      }
      return standard;
    });

    // Bob's GLBs carry no UVs; add box-projected ones once any material uses a shader map.
    const geometry = mesh.geometry;
    if (replaced.some((m) => m instanceof THREE.MeshStandardMaterial && m.map)) {
      const positions = geometry.getAttribute("position");
      let normals = geometry.getAttribute("normal");
      if (!normals) {
        geometry.computeVertexNormals();
        normals = geometry.getAttribute("normal");
      }
      if (positions && normals) {
        const uv = boxProjectedUvs(positions.array, normals.array);
        geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      }
    }

    mesh.material = Array.isArray(mesh.material) ? replaced : replaced[0];
  });
}
