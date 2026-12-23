import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Letzter Bildschritt in einem Durchgang: Belichtung, filmische Tonwertkurve,
// Farbstimmung des Levels, Randabdunklung und feines Filmkorn.

const VORGABE = { belichtung: 1, kontrast: 1.06, saettigung: 1.05, schatten: 0xffffff, lichter: 0xffffff, vignette: 0.32, korn: 0.018 };

export function abschlussPass(bild = {}) {
  const w = { ...VORGABE, ...bild };
  const farbe = (c) => new THREE.Color().setHex(c, THREE.LinearSRGBColorSpace);
  const pass = new ShaderPass(new THREE.ShaderMaterial({
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: null }, zeit: { value: 0 }, belichtung: { value: w.belichtung }, kontrast: { value: w.kontrast }, saettigung: { value: w.saettigung },
      schatten: { value: farbe(w.schatten) }, lichter: { value: farbe(w.lichter) }, vignette: { value: w.vignette }, korn: { value: w.korn },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float zeit, belichtung, kontrast, saettigung, vignette, korn; uniform vec3 schatten, lichter; varying vec2 vUv;
      vec3 film(vec3 c){ // ACES-Näherung nach Stephen Hill
        c = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777) * c;
        c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
        return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * c, 0., 1.);
      }
      void main(){
        vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.);
        vec2 r = vUv - .5;
        c *= belichtung * (1. - vignette * smoothstep(.12, .62, dot(r, r) * 1.6));
        // Leuchtende Farben behalten ihren Farbton, statt ins Weiße zu kippen
        float h = dot(c, vec3(.2126,.7152,.0722)) + 1e-4;
        vec3 ton = clamp(c / h * film(vec3(h / .6)), 0., 1.);
        c = mix(film(c / .6), ton, .4);
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1./2.4)) - .055, step(.0031308, c));
        float l = dot(c, vec3(.2126,.7152,.0722));
        c = mix(vec3(l), c, saettigung);
        c *= mix(schatten, lichter, smoothstep(.05, .7, l));
        c = mix(c, c * c * (3. - 2. * c), kontrast - 1.);
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + mod(zeit * 60., 64.) * 5.588, vec2(.06711056, .00583715))));
        gl_FragColor = vec4(c + (n - .5) * korn, 1.);
      }`,
  }));
  return pass;
}
