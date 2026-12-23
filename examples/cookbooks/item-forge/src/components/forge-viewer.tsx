"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { WebGLRenderer } from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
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

    const setup = async () => {
      try {
        const [THREE, { GLTFLoader }, { OrbitControls }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/loaders/GLTFLoader.js"),
          import("three/examples/jsm/controls/OrbitControls.js"),
        ]);
        if (cancelled) return;

        const width = Math.max(container.clientWidth, 320);
        const height = Math.max(container.clientHeight, 320);
        const nextRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        nextRenderer.setSize(width, height);
        renderer = nextRenderer;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(35, width / height, 0.01, 100);
        scene.add(new THREE.AmbientLight(0xffffff, 1.2));
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
        keyLight.position.set(3, 5, 4);
        scene.add(keyLight);

        const loader = new GLTFLoader();
        loader.load(
          url,
          (gltf) => {
            if (cancelled) return;
            scene.add(gltf.scene);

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
