import * as THREE from 'three';

export interface MieMistUniforms {
  uMistColor: { value: THREE.Color };
  uMistSunColor: { value: THREE.Color };
  uMistSunDir: { value: THREE.Vector3 };
  uMistStrength: { value: number };
}

export function createMieMistUniforms(): MieMistUniforms {
  return {
    uMistColor: { value: new THREE.Color('#e09a5e') },
    uMistSunColor: { value: new THREE.Color('#ffda96') },
    uMistSunDir: { value: new THREE.Vector3(-0.46, 0.16, -0.87).normalize() },
    uMistStrength: { value: 0.92 },
  };
}

/**
 * Injects height-exponential Mie valley haze and forward solar aerial perspective
 * into any MeshStandardMaterial (supports both regular and InstancedMesh objects).
 */
export function applyMieMistToMaterial(
  mat: THREE.MeshStandardMaterial,
  uniforms: MieMistUniforms,
  strengthScale = 1.0,
  key = 'mie_mist_v1'
): void {
  mat.customProgramCacheKey = () => `${key}_${strengthScale.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMistColor = uniforms.uMistColor;
    shader.uniforms.uMistSunColor = uniforms.uMistSunColor;
    shader.uniforms.uMistSunDir = uniforms.uMistSunDir;
    shader.uniforms.uMistStrength = uniforms.uMistStrength;
    shader.uniforms.uMistScale = { value: strengthScale };

    shader.vertexShader =
      `varying vec3 vMieWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vec4 mieWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #else
          vec4 mieWorld = modelMatrix * vec4(transformed, 1.0);
        #endif
        vMieWorldPos = mieWorld.xyz;`
      );

    shader.fragmentShader =
      `uniform vec3 uMistColor;
uniform vec3 uMistSunColor;
uniform vec3 uMistSunDir;
uniform float uMistStrength;
uniform float uMistScale;
varying vec3 vMieWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `
        vec3 mieToFrag = vMieWorldPos - cameraPosition;
        float mieDist = length(mieToFrag);
        vec3 mieDir = mieToFrag / max(mieDist, 0.001);

        // Low-lying fjord/valley mist pooling smoothly below y ~ 42m
        float valleyPool = exp(-max(0.0, vMieWorldPos.y - 4.0) * 0.042);
        float nearClear = smoothstep(95.0, 380.0, mieDist);
        float farAerial = smoothstep(155.0, 680.0, mieDist);

        // Forward Mie solar scatter lobe (Henyey-Greenstein style glow looking toward sun)
        float cosSun = max(0.0, dot(mieDir, normalize(uMistSunDir)));
        float mieGlow = pow(cosSun, 3.0) * 0.65 + pow(cosSun, 10.0) * 0.38;
        vec3 mistTint = mix(uMistColor, uMistSunColor, clamp(mieGlow * 0.56, 0.0, 0.85));

        float effStrength = uMistStrength * uMistScale;
        float valleyAlpha = clamp(
          valleyPool * nearClear * 0.68 * effStrength +
          farAerial * (0.28 + mieGlow * 0.38) * effStrength,
          0.0,
          0.74
        );
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mistTint, valleyAlpha);
        #include <fog_fragment>
        `
      );
  };
  mat.needsUpdate = true;
}
