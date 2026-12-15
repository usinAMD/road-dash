import * as THREE from 'three';

export function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWarp: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uWarp;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 zenith = mix(vec3(0.035, 0.055, 0.12), vec3(0.02, 0.09, 0.17), uWarp);
        vec3 midSky = mix(vec3(0.11, 0.14, 0.25), vec3(0.05, 0.18, 0.30), uWarp);
        vec3 horizon = mix(vec3(0.48, 0.22, 0.20), vec3(0.12, 0.38, 0.52), uWarp);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.24, 0.78, h));

        // Sunset / horizon glow centered down -Z
        vec3 sunDir = normalize(vec3(0.0, 0.11, -1.0));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        vec3 sunTint = mix(vec3(1.0, 0.62, 0.36), vec3(0.35, 0.85, 1.0), uWarp);
        col += sunTint * pow(sunAmt, 14.0) * 0.55;
        col += vec3(1.0, 0.88, 0.72) * smoothstep(0.9965, 0.9992, sunAmt) * (1.0 - uWarp * 0.65);

        // Subtle starfield in upper sky
        vec2 starUv = floor(dir.xz / max(0.18, dir.y + 0.25) * 48.0);
        float s = hash(starUv);
        if (s > 0.992 && h > 0.18) {
          float twinkle = 0.5 + 0.5 * sin(uTime * 2.5 + s * 60.0);
          col += vec3(0.85, 0.92, 1.0) * twinkle * smoothstep(0.18, 0.5, h) * 0.65;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createShieldMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uColor: { value: new THREE.Color('#38bdf8') },
      uOpacity: { value: 0.22 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(N, V)), 2.4);
        float scan = 0.5 + 0.5 * sin(vLocalPos.y * 18.0 - uTime * 7.0);
        float alpha = (fresnel * 0.85 + scan * 0.12) * (uOpacity + uPulse * 0.65);
        vec3 col = uColor * (1.0 + uPulse * 0.9);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }
    `,
  });
}

export function createBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#fef3c7') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        // vUv.y goes 0 at tip/base along cone length
        float fade = smoothstep(0.0, 0.85, vUv.y) * 0.24;
        gl_FragColor = vec4(uColor, fade);
      }
    `,
  });
}
