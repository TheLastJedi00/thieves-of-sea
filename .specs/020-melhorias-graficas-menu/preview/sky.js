/**
 * Nuvens, tempestade, névoa e caminho do sol, postos por cima dos shaders do próprio jogo, só nesta prévia.
 * Com `on` em 0, cada shader faz exatamente o que faz hoje.
 */
export const KNOBS = { on: { value: 1 }, time: { value: 0 }, cover: { value: 0.35 }, tint: { value: null }, sunPath: { value: 1 }, reach: 1600 };

const swap = (source, from, to) => {
  if (!source.includes(from)) throw new Error(`O shader do jogo mudou: falta "${from.slice(0, 60)}"`);
  return source.replace(from, to);
};

const PIXEL = '0.005';

const CLOUDS = /* glsl */ `
uniform float pvOn;
uniform float pvTime;
uniform float pvCover;
uniform vec3 pvTint;

/** Os tufos do jogo, com cada um crescendo e encolhendo no próprio ritmo. */
vec3 pvPuffs(vec2 p, float seed, float period) {
  vec2 corner = floor(p - 0.5);
  float top = 0.0;
  vec3 sum = vec3(0.0, 0.0, 1e-4);
  for (int i = 0; i < 4; i++) {
    vec2 cell = corner + vec2(i & 1, i >> 1);
    float pick = hash(vec3(cell, seed));
    float beat = 6.2832 * (pvTime / (period * mix(0.7, 1.4, fract(pick * 31.0))) + pick);
    vec2 sway = 0.1 * vec2(sin(beat), cos(beat * 0.7));
    vec2 off = (p - cell - 0.5 - 0.5 * (vec2(pick, fract(pick * 57.0)) - 0.5) - sway) / (mix(0.55, 0.72, pick) * (1.0 + 0.14 * sin(beat + 2.0)));
    float bulge = 1.0 - dot(off, off);
    if (bulge <= 0.0) continue;
    top = max(top, bulge);
    sum += bulge * bulge * vec3(off, 1.0);
  }
  return vec3(top, sum.xy / sum.z);
}

/** Nuvens de bom tempo: figuras separadas, de base reta, feitas de bolas, nos pixels do sol e em 6 degraus. */
vec3 pvClouds(vec3 color, vec3 air, vec3 dir) {
  if (dir.y < 0.02) return color;
  float el = asin(dir.y);
  float az = atan(dir.x, -dir.z);
  float sunAz = atan(atmosphereSun.x, -atmosphereSun.z);
  for (int layer = 0; layer < 4; layer++) {
    float l = float(layer);
    float base = layer == 0 ? 0.045 : layer == 1 ? 0.13 : layer == 2 ? 0.27 : 0.5;
    float widest = layer == 0 ? 0.17 : layer == 1 ? 0.27 : layer == 2 ? 0.38 : 0.5;
    float flatten = cos(base + 0.05);
    float count = floor(6.2832 * flatten / (widest * 1.2));
    float span = 6.2832 / count;
    float drift = floor(pvTime * (0.0006 + 0.0006 * l) / ${PIXEL}) * ${PIXEL};
    float turn = (az + drift) / span + l * 0.37;
    float id = mod(floor(turn), count);
    vec3 seed = vec3(id, l, 3.0);
    if (hash(seed) > pvCover) continue;
    float width = widest * mix(0.4, 1.0, hash(seed + 11.0));
    float room = span * flatten;
    // Um quadro em pé diante de quem olha: a base fica reta e de nível em qualquer canto da tela.
    float aside = (fract(turn) - 0.5) * span - (hash(seed + 23.0) - 0.5) * (span - width / flatten);
    if (abs(aside) > 1.2) continue;
    float lift = base + 0.05 * (1.0 + l * 0.5) * hash(seed + 31.0);
    float x = tan(aside) * cos(lift);
    float y = (tan(el) / cos(aside) - tan(lift)) * cos(lift) * cos(lift);
    x = (floor(x / ${PIXEL}) + 0.5) * ${PIXEL};
    y = (floor(y / ${PIXEL}) + 0.5) * ${PIXEL};
    float height = width * mix(0.3, 0.46, hash(seed + 41.0));
    if (y < 0.0 || y > height * 1.3 || abs(x) > width * 0.6) continue;
    float front = 0.0;
    vec3 normal = vec3(0.0);
    float lean = hash(seed + 53.0) - 0.5;
    for (int i = 0; i < 11; i++) {
      float pick = hash(vec3(float(i), id, l + 7.0));
      bool low = i < 7;
      float u = low ? float(i) / 3.0 - 1.0 : (float(i) - 8.5) / 1.5;
      float swell = 1.0 + 0.06 * sin(6.2832 * (pvTime / mix(14.0, 30.0, pick) + pick));
      float r = (low ? height * mix(0.3, 0.44, pick) * (1.0 - 0.45 * u * u) : height * mix(0.27, 0.38, pick)) * swell;
      vec2 at = low ? vec2(u * width * 0.4, r * 0.3) : vec2((u * 0.19 + lean * 0.16) * width, height * mix(0.42, 0.68, pick) * (1.0 - 0.3 * u * u));
      vec2 off = (vec2(x, y) - at) / r;
      float bulge = 1.0 - dot(off, off);
      if (bulge <= 0.0) continue;
      // As bolas se fundem umas nas outras: nada de emenda reta entre elas.
      float weight = bulge * bulge * r * (low ? 1.0 : 1.3);
      front += weight;
      normal += weight * vec3(off, sqrt(bulge));
    }
    if (front <= 0.0) continue;
    normal = normalize(normal);
    vec3 sun = normalize(vec3(sin(sunAz - az), atmosphereSun.y + 0.55, 0.35 - 0.55 * cos(sunAz - az)));
    float light = clamp(0.42 + 0.55 * dot(normal, sun), 0.0, 1.0) * mix(0.62, 1.0, smoothstep(0.0, 0.5, y / height));
    light = floor(light * 6.0 + 0.5) / 6.0;
    vec3 shade = mix(atmosphereHorizon, atmosphereZenith, 0.45) * 0.82 * mix(vec3(1.0), pvTint, 0.7);
    vec3 lit = pvTint * (mix(atmosphereHorizon, vec3(dot(atmosphereHorizon, vec3(0.333))), 0.5) * 0.95 + atmosphereSunLight * 0.15 * atmosphereSunClear);
    color = mix(mix(shade, max(lit, shade), light), air, 0.75 * exp(-9.0 * el));
  }
  return color;
}

/** Como \`atmosphereCloud\`, mas a nuvem alta passa da bruma: só o pé dela some. */
vec3 pvCloud(vec3 color, vec3 air, vec3 cloud, vec3 dir, vec2 chord, float depth) {
  float away = chord.x * 1000.0;
  float haze = 0.6 * smoothstep(300.0, 1700.0, away);
  float mist = exp(-10.0 * dir.y) * smoothstep(100.0, 1200.0, away);
  return mix(color, mix(cloud, air, 1.0 - (1.0 - haze) * (1.0 - mist)), atmosphereAmount * (1.0 - exp(-depth)));
}
`;

function newStorm(source) {
  const from = source.indexOf('vec3 stormSky(');
  let storm = source.slice(from, source.indexOf('void main()')).replace('vec3 stormSky(', 'vec3 pvStorm(');
  // A chuva desliza.
  storm = swap(storm, 'at.x * 26.0 + at.y * 5.0)', 'at.x * 26.0 + at.y * 9.0 + pvTime * 0.5)');
  // Bigorna: uma aba larga e fina no alto.
  storm = swap(storm, '    // Ao lado dele, a chuva', `    // O corpo sobe estreito, com cúpulas acima da aba.
    float dome = 0.74 + 0.05 * sin(at.x * 9.0 + flash.w) - 1.1 * at.x * at.x;
    inner = min(dome - at.y, 0.44 + 0.06 * sin(at.y * 9.0 + flash.w) - abs(at.x));
    inner = max(inner, 0.32 * (1.0 - length((at - vec2(0.02, 0.55)) / vec2(0.62, 0.12))));
    // Ao lado dele, a chuva`);
  storm = swap(storm, 'puffs(at * vec2(4.0, 5.0), flash.w)', 'pvPuffs(at * vec2(4.0, 5.0), flash.w, 30.0)');
  storm = swap(storm, 'puffs(at * vec2(11.0, 13.0), flash.w + 5.0)', 'pvPuffs(at * vec2(11.0, 13.0), flash.w + 5.0, 11.0)');
  // Nuvem rolo: um cordão baixo e curvo de tufos, mais escuro, na frente da chuva.
  storm = swap(storm, '    cloud += FLASH_COLOR * 0.75', `    float roll = at.y - (0.235 - 0.1 * at.x * at.x);
    if (abs(roll) < 0.09 && abs(at.x) < 0.9) {
      vec3 cord = pvPuffs(vec2(at.x * 7.0 + pvTime * 0.02, roll * 11.0 + 0.5), flash.w + 9.0, 16.0);
      vec3 curl = pvPuffs(vec2(at.x * 17.0 + pvTime * 0.05, roll * 24.0 + 0.5), flash.w + 13.0, 9.0);
      float body = (0.03 + 0.055 * (0.6 * cord.x + 0.4 * curl.x)) * (1.0 - at.x * at.x / 0.4) - abs(roll);
      if (body > 0.0) {
        float lit = clamp(0.3 + 0.35 * (0.6 * cord.z + 0.4 * curl.z) + 5.0 * roll, 0.0, 1.0);
        lit = floor(lit * 6.0 + 0.5) / 6.0;
        vec3 low = mix(atmosphereStormLow, atmosphereStormHigh, 0.4);
        cloud = low * mix(0.42, 1.25, lit);
        depth = max(depth, 1.5 * storm.z * stormDetail);
      }
    }
    cloud += FLASH_COLOR * 0.75`);
  storm = swap(storm, 'atmosphereCloud(', 'pvCloud(');
  return storm;
}

export function patchSky(sky) {
  const { material } = sky;
  Object.assign(material.uniforms, { pvOn: KNOBS.on, pvTime: KNOBS.time, pvCover: KNOBS.cover, pvTint: KNOBS.tint });
  let source = material.fragmentShader;
  const storm = newStorm(source);
  source = swap(source, 'void main() {', `${CLOUDS}\n${storm}\nvoid main() {`);
  source = swap(source, '  if (atmosphereStormCount > 0) color = stormSky(color, air, dir);', `  if (pvOn > 0.5 && stormDetail > 0.0) color = mix(color, pvClouds(color, air, dir), step(0.3, stormDetail));
  if (atmosphereStormCount > 0) color = pvOn > 0.5 ? pvStorm(color, air, dir) : stormSky(color, air, dir);`);
  material.fragmentShader = source;
  material.needsUpdate = true;
}

/** Caminho do sol do Ultra: o brilho de hoje, sem as marolas ao longe, mais um largo e fraco, os dois em degraus. */
export function patchWater(material) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, { pvOn: KNOBS.on, pvSunPath: KNOBS.sunPath });
    let source = swap(shader.fragmentShader, 'void main() {', 'uniform float pvOn;\nuniform float pvSunPath;\nvoid main() {');
    source = swap(source, 'outgoingLight += atmosphereSunLight * atmosphereSunClear * 0.35 * glint * (1.0 - foamCover);', `
if (pvOn > 0.5 && pvSunPath > 0.5) {
  float pvAway = length(waterEye - waterPoint);
  vec3 pvNormal = normalize(mix(waterNormal, waveNormal, smoothstep(50.0, 150.0, pvAway)));
  float pvCore = pow(max(dot(reflect(-toEye, pvNormal), atmosphereSun), 0.0), 90.0);
  vec3 pvFlat = normalize(mix(pvNormal, vec3(0.0, 1.0, 0.0), 0.45));
  float pvWide = pow(max(dot(reflect(-toEye, pvFlat), atmosphereSun), 0.0), 34.0);
  glint = floor(pvCore * 4.0 + 0.5) / 4.0 + 0.5 * floor(pvWide * 4.0 + 0.5) / 4.0;
  glint = mix(glint, pvCore + 0.5 * pvWide, waterSoft);
}
outgoingLight += atmosphereSunLight * atmosphereSunClear * 0.35 * glint * (1.0 - foamCover);`);
    shader.fragmentShader = source;
  };
  material.customProgramCacheKey = () => 'previa-020';
  material.needsUpdate = true;
}

/** Névoa da spec: nítido até 56% do alcance, silhueta até 94% e nada além. Muda o objeto do quadro, que todos leem. */
export function patchFog(lighting, onFrame) {
  const update = lighting.update.bind(lighting);
  lighting.update = (atmosphere, sky) => {
    onFrame();
    if (KNOBS.on.value > 0.5 && atmosphere.fogEnd > KNOBS.reach) {
      const reach = KNOBS.reach;
      Object.assign(atmosphere, { fogDensity: 1.2 / reach, fogStart: 0.6 * reach, fogEnd: reach, fogHeight: 90 });
      // A bruma clareia o horizonte, no céu e na água ao mesmo tempo.
      const pale = 1.12 * (0.25 * atmosphere.horizon[0] + 0.6 * atmosphere.horizon[1] + 0.15 * atmosphere.horizon[2]);
      atmosphere.horizon = atmosphere.horizon.map((value) => value + 0.4 * (pale - value));
      // A tempestade só se vê a menos de 2,5 km do centro.
      for (const wall of sky.walls) wall.density *= Math.min(1, Math.max(0, (2.7 - Math.hypot(wall.x, wall.y)) / 0.2));
    }
    update(atmosphere, sky);
  };
}
