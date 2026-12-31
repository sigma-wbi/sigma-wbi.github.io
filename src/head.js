// 첫 화면의 3D 얼굴. 천천히 고개를 돌리며 얼굴 위에서 해 온 일을 보여 준다: 선명화, 환자 좌표, 두부계측, 턱 속의 CT, 디텍터 영상. 옆으로 끌어도 넘어간다. 정면에서는 입에 손을 대면 이와 뼈가 비치고, 머리에 대면 머리가 점으로 풀리며 생각의 그물이 드러난다. 누르면 그 이야기가 있는 곳으로 내려간다.
// 겉(피부)과 속(뿌연 윤곽 + 치아와 신경 + 유리처럼 비치는 뼈)을 두 장으로 따로 그린 다음, 화면 공간의 원 안에서만 섞는다. 그래서 어느 각도로 돌려도 그 방향 그대로 들여다보인다.
import { BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, Vector4, LineSegments, NeutralToneMapping, Points, DirectionalLight, Group, HalfFloatType, HemisphereLight, Mesh, MeshStandardMaterial, NoBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, Scene, ShaderMaterial, TextureLoader, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder-reference';
import FIT from './fit.json';

const COLOR = { maxilla: 1, mandible: 1, teethUp: '#fbf7ee', teethLow: '#fbf7ee', canal: '#f0705a' }, SEG = { teethUp: '#ffc94d', teethLow: '#ff9d5c' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), turn = (x, y) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), x).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), y));

async function open(box) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas'), renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
  renderer.setClearColor(0, 0); renderer.autoClear = false;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [head, jaw, map] = await Promise.all([loader.loadAsync('img/face/head.glb'), loader.loadAsync('img/face/jaw.glb'), new TextureLoader().loadAsync('img/face/head.webp')]);
  map.flipY = false; map.colorSpace = SRGBColorSpace; map.anisotropy = 8;

  // 무대 셋: 도는 묶음은 따로지만 자세(회전)는 하나를 함께 쓴다. 조명은 돌지 않는다.
  const stage = (soft, ...objects) => {
    const scene = new Scene(), pivot = new Group(), light = (color, power, ...at) => { const l = new DirectionalLight(color, power); l.position.set(...at); return l; };
    scene.add(pivot, light('#fff', .95 * soft, -.9, .9, 3), light('#fff', .55 * soft, 1.4, .1, 2.6), light('#d9f0f7', 1.1, 2.6, 1.2, -2.4), light('#fff', .6, -2.6, 1.4, -2), new HemisphereLight('#ffffff', '#e4e7ea', 2.15 / soft)); pivot.add(...objects); return { scene, pivot };
  };
  const put = (object, { p, s, r = [0, 0, 0] }) => { const g = new Group(); g.position.set(...p); g.scale.setScalar(s); g.rotation.set(...r); g.add(object); return g; };
  const dress = (object, material) => { const o = object.clone(); o.traverse((m) => { if (m.isMesh) material(m); }); return o; };
  const nameOf = (m) => { for (let o = m; o; o = o.parent) if (COLOR[o.name]) return o.name; };
  const skin = new MeshStandardMaterial({ map, roughness: .72, metalness: 0, blending: NoBlending });
  // 가슴 아래는 잘린 밑단이 보이지 않게 흐려지며 사라진다. 높이는 압축된 좌표를 되돌려 잰다
  let body; head.scene.traverse((m) => { if (m.isMesh) body = m; });
  const height = `position.y * ${body.scale.y.toExponential(6)}`, low = 'gl_FragColor *= smoothstep(.05, .13, up);', front = { value: 1 };
  const grid = { value: 0 }, cut = { value: .59 }, seg = { value: 0 }, mid = { value: 0 }, melt = { value: 0 }, S = body.scale.x.toExponential(6), O = `vec3(${body.position.toArray().map((q) => q.toFixed(6))})`; skin.side = 2;
  // 머리가 풀리는 경계: 정수리에서 이마 위까지 내려온다. 겉과 점이 같은 식을 쓴다
  const EDGE = `uniform float melt;
float lump(vec3 p) { p *= 21.; return sin(p.x + 1.7 * sin(p.y * .8)) * sin(p.y * 1.3 + p.z) * sin(p.z + 1.3 * sin(p.x * .9)); }
float edge(vec3 p) { return mix(1.03, .765, melt) + lump(p) * .006 + .05 * p.z; }
`;
  skin.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { grid, melt, cut });
    s.vertexShader = s.vertexShader.replace('void main() {', `varying float up; varying vec3 spot;\nvoid main() { up = ${height}; spot = position * ${S} + ${O};`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${EDGE}varying float up; varying vec3 spot; uniform float grid, cut;
float rule(float x, float w) { float d = abs(fract(x - .5) - .5) / fwidth(x); return 1. - smoothstep(w - .5, w + .7, d); }
void main() { if (melt > .001) { vec3 c = floor(spot * 420.); float rest = smoothstep(.05, -.06, spot.y - edge(spot)); if (rest < .02 + .98 * fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453)) discard; } `)
      .replace('#include <dithering_fragment>', `
  if (grid > .001) {
    float on = smoothstep(0., .06, grid * 1.1 - spot.y), edge = on * (1. - smoothstep(.0, .05, abs(grid * 1.1 - spot.y - .03))), lit = dot(gl_FragColor.rgb, vec3(.33));
    float line = max(max(rule(spot.x * 25., .5), rule(spot.y * 25., .5)), rule(spot.z * 25., .5)) * .5, axis = max(1. - smoothstep(.0012, .0026, abs(spot.x)), 1. - smoothstep(.0012, .0026, abs(spot.y - .59)));
    vec3 net = mix(vec3(.020, .070, .085) + lit * vec3(.10, .24, .27), vec3(.62, .86, .88), line); net = mix(net, vec3(.86, .10, .055), axis); net = mix(net, vec3(1.), 1. - smoothstep(.0012, .0026, abs(spot.y - cut))) + edge * vec3(.25, .4, .4); gl_FragColor.rgb = mix(gl_FragColor.rgb, net, on);
  }
  if (!gl_FrontFacing) gl_FragColor.rgb = vec3(.030, .115, .140);
  ${low}`);
  };
  // 속을 들여다볼 때의 바탕: 윤곽만 남은 뿌연 머리
  const shade = new ShaderMaterial({
    blending: NoBlending, vertexShader: `varying vec3 n, v; varying float up; void main() { up = ${height}; vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 n, v; varying float up; void main() { float r = pow(1. - abs(dot(normalize(n), normalize(v))), 1.6); gl_FragColor = vec4(mix(vec3(.045, .125, .150), vec3(.20, .40, .45), r), 1.); ${low} }` });
  // 다문 입은 속 위에 반투명하게 남긴다. 정면에서는 입 둘레까지 넓게 남겨, 이를 드러낸 표정으로 보이지 않게 한다
  const lips = new MeshStandardMaterial({ map, roughness: .72, metalness: 0, transparent: true, depthTest: false }), keep = { value: 0 };
  lips.onBeforeCompile = (s) => {
    s.uniforms.keep = keep; s.uniforms.front = front;
    s.vertexShader = s.vertexShader.replace('void main() {', `varying vec3 spot;\nvoid main() { spot = position * ${S} + ${O};`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 spot; uniform float keep, front;\nvoid main() { float rim = length((spot.xy - vec2(${FIT.mouth})) / mix(vec2(.090, .048), vec2(.150, .100), front)); if (rim > 1. || spot.z < .12) discard;`).replace('#include <dithering_fragment>', 'gl_FragColor.a = keep * (1. - smoothstep(.45, 1., rim));');
  };
  // 뼈는 유리처럼: 마주 보는 면은 비치고 가장자리로 갈수록 짙다. 촬영 범위의 끝은 정점 색을 따라 사라진다
  const glass = (fade) => new ShaderMaterial({
    transparent: true, vertexColors: fade, side: 2, uniforms: { seg }, vertexShader: `varying vec3 n, v; varying float k; void main() { k = ${fade ? 'color.r' : '1.'}; vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 n, v; varying float k; uniform float seg; void main() { vec3 a = normalize(n), e = normalize(v); if (dot(a, e) < 0.) a = -a; float r = pow(1. - dot(a, e), 1.5), lit = .72 + .38 * max(dot(a, normalize(vec3(-.4, .6, .7))), 0.); gl_FragColor = vec4(mix(mix(vec3(.62, .78, .80), vec3(.86, .97, .98), r), ${fade ? 'vec3(.30, .55, .95)' : 'vec3(.16, .74, .62)'}, seg * .75) * lit, k * mix(.5, .95, r)); }` });
  const inside = (keep, wear) => put(dress(jaw.scene, (m) => { const k = nameOf(m); m.visible = keep.includes(k); m.material = wear(k); }), FIT.jaw);
  const paint = [], solid = (k) => { const m = new MeshStandardMaterial({ color: COLOR[k], metalness: 0, roughness: k === 'canal' ? .5 : .38, side: 2 }); if (SEG[k]) paint.push([m, m.color.clone(), new Color(SEG[k])]); return m; }, bones = ['maxilla', 'mandible'];
  const outer = stage(1, put(dress(head.scene, (m) => { m.material = skin; }), FIT.head)), dark = stage(1, put(dress(head.scene, (m) => { m.material = shade; }), FIT.head));
  const teeth = stage(1.05, inside(['teethUp', 'teethLow', 'canal'], solid)), veil = stage(1, inside(bones, () => new MeshStandardMaterial({ colorWrite: false, side: 2, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }))), bone = stage(1, inside(bones, (k) => glass(k === 'maxilla'))), mouth = stage(1, put(dress(head.scene, (m) => { m.material = lips; }), FIT.head));
  // 생각: 머리 겉면이 점으로 풀려 조금씩 떠오르고, 그 안에서 가까운 점끼리 이은 그물 위로 신호가 지나간다
  const mind = (() => {
    const clock = { value: 0 }, size = { value: 1 }, burst = { value: 0 }, u = { melt, clock, size, burst };
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const shape = (xyz, more) => { const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(xyz), 3)); for (const [k, [list, n]] of Object.entries(more)) g.setAttribute(k, new BufferAttribute(new Float32Array(list), n)); return g; };
    // 겉면에서 고르게 뽑은 점
    const crown = [], out = [], dice = [], a = new Vector3(), n = new Vector3(), pick = new MeshSurfaceSampler(body).setRandomGenerator(rnd).build();
    for (let i = 0; i < 200000 && dice.length < 30000; i++) { pick.sample(a, n); a.multiply(body.scale).add(body.position); if (a.y < .69) continue; crown.push(a.x, a.y, a.z); out.push(n.x, n.y, n.z); dice.push(rnd()); }
    const dust = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u,
      vertexShader: `${EDGE}attribute vec3 out3; attribute float k; uniform float clock, size, burst; varying float a, hot;
void main() { vec3 p = position; float gone = smoothstep(-.065, .045, p.y - edge(p)), far = fract(k * 7.31 + clock * .05), fly = step(.88, fract(k * 91.7));
  vec3 way = out3 * (.001 + .009 * k * k + burst * (.05 + .16 * k * k)) + vec3(lump(p + clock * .013), 0., lump(p.zxy - clock * .011)) * .012; way += fly * far * (out3 * .05 + vec3(0., .13, 0.));
  vec3 e = normalMatrix * out3; vec4 q = modelViewMatrix * vec4(p + way * gone, 1.); gl_Position = projectionMatrix * q;
  hot = smoothstep(.1, 1., out3.y); a = gone * (e.z < 0. ? .10 : mix(.95, .08, smoothstep(.15, .9, e.z))) * mix(1., (1. - far) * smoothstep(0., .1, far), fly) * (1. - burst * .55); gl_PointSize = size * (1.5 + 1.1 * fract(k * 53.)); }`,
      fragmentShader: 'varying float a, hot; void main() { float d = length(gl_PointCoord - .5) * 2.; float s = (1. - smoothstep(.7, 1., d)) * a; if (s < .01) discard; gl_FragColor = vec4(mix(vec3(.008, .030, .036), vec3(.010, .075, .092), hot), s); }' });
    // 그물
    const P = [], at = [], glow = [], link = [], pulse = [];
    while (P.length < 260) { const q = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], r = Math.hypot(...q); if (r > 1 || r < .45 || q[1] < -.5) continue; P.push([q[0] * .108 + Math.sign(q[0]) * .006, .800 + q[1] * .078, .000 + q[2] * .140]); }
    P.forEach((a, i) => { at.push(...a); glow.push(rnd()); P.map((b, j) => [Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), j]).sort((x, y) => x[0] - y[0]).slice(1, 4).forEach(([, j]) => { if (j < i && P[j][0] * a[0] < 0) return; const k = rnd(); link.push(...a, ...P[j]); pulse.push(k, k + .12); }); });
    const wear = (dot) => new ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'attribute float k; varying float g, low; uniform float clock, size, burst; void main() { float t = fract(k - clock * .22); g = smoothstep(.80, 1., t); vec3 p = position; low = smoothstep(.735, .785, p.y); p += (p - vec3(0., .77, 0.)) * burst * .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); gl_PointSize = size * (3.4 + 3.2 * g); }',
      fragmentShader: `varying float g, low; uniform float melt; void main() { ${dot ? 'float d = length(gl_PointCoord - .5); if (d > .5) discard;' : ''} gl_FragColor = vec4(mix(vec3(.012, .20, .245), vec3(.02, .62, .74), g), low * smoothstep(.55, 1., melt) * ${dot ? '1.' : 'mix(.50, 1., g)'}); }` });
    return { clock, size, burst, ...stage(1, put(new LineSegments(shape(link, { k: [pulse, 1] }), wear(false)), FIT.head), put(new Points(shape(at, { k: [glow, 1] }), wear(true)), FIT.head), put(new Points(shape(crown, { out3: [out, 3], k: [dice, 1] }), dust), FIT.head)) };
  })();
  // 디텍터 영상: 광선이 살과 뼈와 이를 지난 길이를 잰다. 뒷면까지의 거리에서 앞면까지의 거리를 빼면 두께다
  const ray = (weight, fade) => new ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: 2, vertexColors: fade, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, uniforms: { mid },
    vertexShader: `varying float z, k; void main() { k = ${fade ? 'color.r' : '1.'}; vec4 p = modelViewMatrix * vec4(position, 1.); z = -p.z; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying float z, k; uniform float mid; void main() { gl_FragColor = vec4(${weight}, 0.) * (gl_FrontFacing ? mid - z : z - mid) * k; }` });
  const film = stage(1, put(dress(head.scene, (m) => { m.material = ray('1., 0., 0.'); }), FIT.head), inside([...bones, 'teethUp', 'teethLow'], (k) => ray(k.startsWith('teeth') ? '0., 0., 1.' : '0., 1., 0.', k === 'maxilla')));
  const stages = [outer, dark, teeth, veil, bone, mouth, mind, film];

  const layer = [0, 1, 2].map(() => new WebGLRenderTarget(1, 1, { samples: 4, type: HalfFloatType }));
  const blend = new ShaderMaterial({ depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { a: { value: layer[0].texture }, b: { value: layer[1].texture }, c: { value: layer[2].texture }, plate: { value: new Vector4() }, xray: { value: 0 }, clean: { value: 0 }, desk: { value: 0 }, ghost: { value: 0 }, pop: { value: new Vector3() }, full: { value: new Vector4(1, 1, 1, 1) }, win: { value: [new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1)] }, lens: { value: new Vector4(0, 0, 1, 2) }, eye: { value: new Vector2() }, zoom: { value: 0 }, size: { value: new Vector2(1, 1) }, dot1: { value: 1 }, at: { value: new Vector2() }, r: { value: 0 }, open: { value: 0 }, dull: { value: 0 }, line: { value: 0 }, time: { value: 0 }, px: { value: new Vector2(1, 1) } },
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; uniform sampler2D a, b, c; uniform vec4 plate; uniform vec2 at; uniform float r, open, dull, line, time, xray, clean, dot1; uniform vec2 px, eye, size; uniform vec4 full, lens, win[3]; uniform float desk, ghost, zoom; uniform vec3 pop;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float mu(vec2 p) { vec3 t = max(texture2D(c, p).rgb, 0.); return t.r * 2.0 + t.g * 17. + t.b * 34.; }
// 화면의 q 자리에 보일 얼굴. old가 1이면 처리 전, crisp만큼 더 또렷하게
vec4 look(vec2 q, float opened, float old, float crisp) {
  vec2 u = q / size; float d = distance(q, at) / max(r, 1.);
  vec4 face = texture2D(a, u);
  if (dull > .001 && old > .5) {   // 처리 전: 흐리고, 거칠고, 대비가 낮다
    vec4 sum = face; for (int i = 1; i < 24; i++) { float q = float(i) * 2.39996; sum += texture2D(a, u + px * sqrt(float(i) / 24.) * vec2(cos(q), sin(q))); } sum /= 24.;
    float g = dot(sum.rgb, vec3(.3, .59, .11)), n = grain(floor(q / 3.) + floor(time * 12.)) - .5; vec4 raw = vec4(vec3(.055 + g * .55) + n * .085, 1.) * sum.a; raw.a = sum.a;
    face = mix(face, raw, dull);
  } else if (crisp > .001) { vec4 sum = vec4(0.); for (int i = 0; i < 8; i++) { float w = float(i) * .7854; sum += texture2D(a, u + px * .16 * vec2(cos(w), sin(w))); } face.rgb = max(face.rgb + (face.rgb - sum.rgb / 8.) * crisp, 0.); }
  vec4 core = texture2D(b, u); float tone = dot(face.rgb, vec3(.3, .59, .11)) / .42;
  core.rgb *= mix(1., clamp(tone, .25, 1.25), .5);   // 입술과 콧방울의 음영만 속에도 남겨, 다문 입 너머로 비치는 것처럼 보이게
  return mix(face, core, (1. - smoothstep(.42, 1., d)) * opened * .96);
}
vec4 finish(vec4 k) {
  vec4 o = vec4(k.rgb / max(k.a, 1e-4), 1.);
  #ifdef TONE_MAPPING
  o.rgb = toneMapping(o.rgb);
  #endif
  o = linearToOutputTexel(o); return vec4(o.rgb * k.a, k.a);
}
vec4 over(vec4 k, vec3 back) { return vec4(k.rgb + back * (1. - k.a), 1.); }
float within(vec4 w, vec2 q) { vec2 e = abs(q - w.xy) - w.zw; return 1. - smoothstep(-1., 0., max(e.x, e.y)); }
vec2 source(vec4 w, vec2 q) { return full.xy + (q - w.xy) / w.zw * full.zw; }
void main() {
  vec2 u = gl_FragCoord.xy / size, q0 = gl_FragCoord.xy;
  gl_FragColor = finish(look(q0, open, step(q0.x, line), 0.));
  if (zoom > .001) {   // 돋보기: 눈 둘레를 키워 처리 전과 후를 반씩
    float inn = (1. - smoothstep(lens.z - 1.5, lens.z, distance(q0, lens.xy))) * zoom;
    if (inn > 0.) gl_FragColor = mix(gl_FragColor, over(finish(look(eye + (q0 - lens.xy) / lens.w, 0., step(q0.x, lens.x), 1.1)), vec3(.83, .875, .882)), inn);
  }
  if (desk > .001) {   // 창 셋: 환자 사진, CT, 측면 X선. 하나로 모이면 같은 자리에 겹친다
    vec4 s = vec4(0.); float k = within(win[1], q0) * pop.y;
    if (k > 0.) s = mix(s, over(finish(look(source(win[1], q0), open, 0., 0.)), vec3(.925, .95, .952)), k);
    k = within(win[2], q0) * pop.z * ghost;
    if (k > 0.) { float m = mu(source(win[2], q0) / size); s = mix(s, vec4(mix(vec3(.030, .050, .058), vec3(.93, .97, .97), pow(1. - exp(-.62 * m), 1.25)), 1.), k); }
    k = within(win[0], q0) * pop.x;
    if (k > 0.) s = mix(s, over(finish(look(source(win[0], q0), 0., 0., 0.)), vec3(.80, .86, .87)), k);
    gl_FragColor = mix(gl_FragColor, s, desk);
  }
  if (xray > .001) {   // 패널 안: 선 위는 저감과 선명화를 마친 영상, 아래는 빛이 모자라 거친 영상. 두꺼운 곳일수록 더 거칠다
    vec2 q = abs(gl_FragCoord.xy - plate.xy) - plate.zw; float inn = 1. - smoothstep(-1., 0., max(q.x, q.y));
    if (inn > 0.) {
      float m = mu(u), soft = 0.; for (int i = 0; i < 8; i++) { float w = float(i) * .7854; soft += mu(u + px * .32 * vec2(cos(w), sin(w))); } soft /= 8.;
      vec2 cell = floor(gl_FragCoord.xy / dot1) + floor(time * 9.) * 17.; float n = grain(cell) + grain(cell + 41.3) + grain(cell + 7.9) - 1.5;
      float fine = m + (m - soft) * .9, rough = soft + n * .36 * exp(min(soft, 3.4) * .36), top = step(plate.y + plate.w - 2. * plate.w * clean, gl_FragCoord.y);
      float v = 1. - exp(-.62 * max(mix(rough, fine, top), 0.)); gl_FragColor = mix(gl_FragColor, vec4(mix(vec3(.030, .050, .058), vec3(.93, .97, .97), pow(v, 1.25)), 1.), inn * xray);
    }
  }
}` });
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = FIT.light;
  const paper = new Scene(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1), camera = new PerspectiveCamera(20, 1, .1, 60); paper.add(new Mesh(new PlaneGeometry(2, 2), blend));

  // 화면의 어디에 얼마나 크게 둘지: 좁은 화면은 가운데, 넓은 화면은 오른쪽
  let W = 1, H = 1, ratio = 1, unit = 1; const middle = [0, 0];
  const fit = () => {
    W = box.clientWidth; H = box.clientHeight; ratio = Math.min(devicePixelRatio, 2); renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); for (const t of layer) t.setSize(Math.round(W * ratio), Math.round(H * ratio));
    const wide = innerWidth > 860, tall = Math.max(FIT.tall, H / (W * (wide ? .62 : 1.2))), far = tall / 2 / Math.tan((camera.fov * Math.PI) / 360);
    camera.aspect = W / H; camera.position.set(0, 0, far); unit = H / (2 * far * Math.tan((camera.fov * Math.PI) / 360));   // 1 = 몇 px
    middle[0] = wide ? W * .69 : W * .5; middle[1] = wide ? Math.max(H * .47, 94 + .345 * unit) : H * .47; camera.setViewOffset(W, H, W / 2 - middle[0], H / 2 - middle[1], W, H); camera.updateProjectionMatrix(); fresh = true;
  };

  // 장면마다 고개의 방향. 네 번째에서 다섯 번째로 갈 때 뒤통수를 지나 한 바퀴를 돈다
  const YAW = [FIT.start[1], -.10, -.72, -Math.PI / 2, -2 * Math.PI - 1.05, -2 * Math.PI - .50, FIT.start[1] - 2 * Math.PI], tour = window.tour || { at: 0, last: 5, turn: 0, busy: () => false, go() {}, visit() {}, mark() {} }, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const aside = new Quaternion(), now = [0, 0, 0], v = new Vector3();
  let yaw = YAW[0], at = tour.at, off = 0, fresh = true, asked = 0, begin = 0, last = 0, mouse = null, held = null, seen = true, stay = 0, wide = FIT.lens, wipe = .5, thaw = 0, drift = 0, clock = 0, rest = 0, auto = false, dive = null, from = null, sweep = 0, plate = [0, 0, 1, 1], pace = 0, seen3 = 0, desk = null, glassAt = [0, 0, 1], eyeAt = [0, 0];
  const place = (x, y, z) => { v.set(x, y, z).applyQuaternion(outer.pivot.quaternion).multiplyScalar(outer.pivot.scale.x).project(camera); return [(v.x * .5 + .5) * W, (-v.y * .5 + .5) * H]; }, jawAt = (x, y) => place(FIT.focus[0] + x, FIT.focus[1] + y, FIT.focus[2]);
  // 얼굴 위에 붙는 선과 글. 3D의 점을 화면으로 옮겨 그린다
  const ns = 'http://www.w3.org/2000/svg', board = box.appendChild(document.createElementNS(ns, 'svg')); board.setAttribute('aria-hidden', 'true');
  const onHead = (x, y, z) => place(x + FIT.head.p[0], y + FIT.head.p[1], z + FIT.head.p[2]), onJaw = (x, y, z) => place(...[x, y, z].map((q, i) => q * FIT.jaw.s + FIT.jaw.p[i]));
  const path = (d, cls = '', k = 1) => `<path class="${cls}" d="${d}" pathLength="1" stroke-dasharray="${k.toFixed(3)} 2"/>`, dot = ([x, y], r = 4) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`, word = (x, y, t, how = 'start', cls = '') => `<text class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${how}">${t}</text>`, to = (...p) => 'M' + p.map((q) => q.map((n) => n.toFixed(1)).join(' ')).join('L');
  // 2026: 따로 떠 있던 창 셋이 한 창으로 모인다. [가운데 x, y, 반 너비, 반 높이]
  const tiles = () => {
    const big = innerWidth > 860, l = big ? middle[0] - .42 * unit : 10, h = big ? Math.min(middle[0] + .43 * unit, W - 24) : W - 10, under = document.getElementById('steps'), low = big && under.offsetLeft + under.offsetWidth > l - 16 ? under.offsetTop - 16 : H - 34, tallest = 1.2 * (h - l), t = big ? Math.max(74, Math.min(middle[1] - tallest * .5, low - tallest)) : 6, b = big ? Math.min(low, t + tallest) : H * .84, e = ease((pace - 1.7) / 1.3);
    const full = [(l + h) / 2, (t + b) / 2, (h - l) / 2, (b - t) / 2], [x, y, a, c] = full, side = big ? clamp(.235 * unit, 132, 236) : 114, pad = big ? 12 : 8, head = big ? 34 : 26, ta = side / 2 - pad, tc = ta * c / a;
    const from = [[x - .50 * a, y - .50 * c, .5 * a, .5 * c], [x + .50 * a, y - .16 * c, .5 * a, .5 * c], [x - .40 * a, y + .50 * c, .5 * a, .5 * c]], goal = [[h - side / 2, t + head + pad + tc, ta, tc], full, full];
    return { full, side, pad, head, e, big, win: from.map((q, i) => q.map((v, k) => v + (goal[i][k] - v) * e)), pop: [0, 1, 2].map((i) => ease((pace - .12 - .22 * i) / .4)), ghost: 1 - ease((pace - 1.8) / .7) };
  };
  const box4 = (x, y, a, b, cls) => `<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${a.toFixed(1)}" height="${b.toFixed(1)}"/>`, mm = (d) => d / FIT.jaw.s * FIT.head.s;
  const drawn = (w, i) => {
    let out = ''; const part = (k) => ease(w * 1.6 - k * .6), part3 = (w, k) => ease(w * 1.6 - k * .6), group = (k, inner) => { if (k > .01) out += `<g opacity="${k.toFixed(3)}">${inner}</g>`; };
    if (!i && innerWidth > 1080) {   // 정면: 비치는 곳이 무엇인지 왼쪽 빈 자리에 적는다. 좁으면 소개 글과 겹쳐서 뺀다
      const note = (k, p, y, a, b) => { const x = middle[0] - .30 * unit; group(k, path(to([x, y], p), 'halo', k) + path(to([x, y], p), '', k) + dot(p, 3.5) + word(x - 14, y + 2, a, 'end', 'mid') + word(x - 14, y + 25, b, 'end')); };
      const m = jawAt(.05, -.01), c = [middle[0] - .175 * unit, onHead(0, .83, 0)[1]]; note(clamp(now[2] * 1.3 - .3, 0, 1), m, m[1], '치과 CT 뷰어 개발', '단면, 파노라마, 3D 렌더링'); note(clamp(thaw * 1.6 - .6, 0, 1), c, c[1], 'AI 활용', '코드는 직접 검토, 새 기술은 매일 확인');
    }
    if (i === 1) { const x = wipe * W, top = onHead(0, .91, 0)[1], end = onHead(0, .30, .2)[1]; group(w, path(`M${x} ${top - 24}V${H}`) + word(x - 12, top - 10, '처리 전', 'end') + word(x + 12, top - 10, '처리 후'));
      // 돋보기, 프레임 시간, 줄자
      const [gx, gy, gr] = glassAt, z = ease((pace - .5) / .6), er = gr / 2.2, big = innerWidth > 860, a = Math.atan2(gy - eyeAt[1], gx - eyeAt[0]), ring = (x, y, r) => `<circle class="ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}"/>`;
      group(w * z, ring(...eyeAt, er) + path(to([eyeAt[0] + er * Math.cos(a), eyeAt[1] + er * Math.sin(a)], [gx - gr * Math.cos(a), gy - gr * Math.sin(a)])) + ring(gx, gy, gr) + path(`M${gx} ${gy - gr}V${gy + gr}`) + word(gx, gy + gr + 24, '선명화 필터', 'middle'));
      const y1 = onHead(0, .463, .264)[1], y2 = onHead(0, .345, .248)[1], rx = middle[0] - (big ? .27 : .30) * unit, long = mm(.118), k = ease((pace - 1.6) / .9); let marks = ''; for (let q = 0; q <= long * k; q += 2) { const y = y1 + (y2 - y1) * q / long; marks += `M${rx} ${y.toFixed(1)}h${q % 10 ? 5 : 11}`; }
      group(w * clamp(k * 3, 0, 1), path(`M${rx} ${y1}V${y2}`, '', k) + `<path d="${marks}"/>` + word(rx - 9, y1 + (y2 - y1) * k / 2 + 5, `${Math.round(long * k)}mm`, 'end'));
      if (big) {
        const n = 26, bw = Math.min(6, .2 * unit / n), x0 = Math.min(gx - n * bw / 2, W - 24 - n * bw), base = gy + gr + 24 + .165 * unit, now = clamp((pace - 2.4) / 1.8, 0, 1) * n; let bars = '';
        for (let q = 0; q < now; q++) { const slow = q < 14, h = (slow ? .062 + .042 * Math.abs(Math.sin(q * 2.3)) : .020 + .004 * Math.sin(q * 1.7)) * unit; bars += box4(x0 + q * bw, base - h, bw - 2, h, slow ? 'bar slow' : 'bar'); }
        group(w * ease((pace - 2.2) / .4), bars + path(`M${x0} ${base + .5}H${x0 + n * bw}`) + word(x0 + n * bw / 2, base + 22, '프레임 시간', 'middle'));
      }
    }
    if (i === 2) {
      const c = [0, .59, 0], far = .40 * part(.3), deep = innerWidth > 860 ? 1.35 : 1.18, ends = [[[far, .59, 0], 'L'], [[-far, .59, 0], 'R'], [[0, .59, far * deep], 'A'], [[0, .59, -far * 1.02], 'P'], [[0, .59 + far * .92, 0], 'H']];
      group(w, ends.map(([p, name]) => { const e = onHead(...p), m = onHead(...c), l = Math.hypot(e[0] - m[0], e[1] - m[1]) || 1; const edge = onHead(...p.map((q, k) => c[k] + (q - c[k]) * .74)); return path(to(edge, e), 'hot') + word(e[0] + ((e[0] - m[0]) / l) * 13, e[1] + ((e[1] - m[1]) / l) * 13 + 5, name, 'middle'); }).join(''));
      // 움직이는 단면의 높이
      const big = innerWidth > 860, y = onHead(0, cut.value, 0)[1], up = Math.round(mm(cut.value - .59)), edgeX = middle[0] + (big ? .275 : .27) * unit; group(w * ease((pace - 1) / .6), path(`M${edgeX} ${y}h${big ? 34 : 14}`) + word(edgeX + (big ? 42 : 18), y + 5, `${up > 0 ? '+' : ''}${up}mm`));
      // 두 지점의 환자 좌표와 그 사이의 거리. 원점은 붉은 축이 만나는 곳, 단위는 mm
      const zero = [0, .59, 0].map((q, k) => (q + FIT.head.p[k] - FIT.jaw.p[k]) / FIT.jaw.s), pts = [[86, 37, -36], [104, 34, -80]], at2 = pts.map((p) => onJaw(...p)), lx = middle[0] + (big ? .30 : .285) * unit, ly = onHead(0, .40, 0)[1], gapY = big ? 92 : 62, tall = big ? 21 : 15;
      const show = ease((pace - 1.8) / .6), far2 = ease((pace - 2.8) / .6);
      pts.forEach((p, n) => { const k = ease((pace - 1.8 - n * .4) / .5), b = [lx, ly + (n - .5) * gapY], [x, y, z] = p.map((q, a) => q - zero[a]), row = [`${x > 0 ? 'L' : 'R'} ${Math.abs(x).toFixed(1)}`, `${z > 0 ? 'A' : 'P'} ${Math.abs(z).toFixed(1)}`, `${y > 0 ? 'H' : 'F'} ${Math.abs(y).toFixed(1)}`];
        group(w * k, path(to(at2[n], [b[0] - 10, b[1]]), 'halo', k) + path(to(at2[n], [b[0] - 10, b[1]]), '', k) + dot(at2[n], 4) + row.map((t, r) => word(b[0], b[1] + 5 + (r - 1) * tall, t)).join('')); });
      const long = Math.hypot(...pts[0].map((q, a) => q - pts[1][a])), c2 = [(at2[0][0] + at2[1][0]) / 2, (at2[0][1] + at2[1][1]) / 2];
      group(w * far2 * show, path(to(...at2), 'hot thick', far2) + `<text x="${c2[0].toFixed(1)}" y="${(c2[1] + (big ? 27 : 19)).toFixed(1)}" text-anchor="middle" style="fill:#fff;stroke:#0b3a44;stroke-width:4px;paint-order:stroke;font-weight:600">${long.toFixed(1)}mm</text>`);
    }
    if (i === 3) {
      const few = innerWidth <= 860 || unit < 760, gap = few ? 6 : 14, { full: [fx, fy, fa, fb], side, pad, head, e, big, win, pop, ghost } = desk, L = fx - fa, R = fx + fa, T = fy - fb, late = ease((pace - 3) / .7), sum = w; w = ease((pace - 6.4) / 1.4);
      // 창 틀과 이름. 모이면 이름 셋이 한 줄의 탭이 된다
      const names = ['환자 관리', 'CT 뷰어', '세팔로'], tab = big ? 92 : 68, order = [1, 2, 0];
      const hide = [2, 0].map((n) => { const [x, y, a, c] = win[n]; return `<clipPath id="cut${n}"><path clip-rule="evenodd" d="M0 0H${W}V${H}H0ZM${x - a} ${y - c}h${2 * a}v${2 * c}h${-2 * a}Z"/></clipPath>`; }).join(''); out += `<defs>${hide}</defs>`;   // 앞 창에 가린 틀은 그리지 않는다
      const behind = (n, inner) => { if (n) inner = `<g clip-path="url(#cut0)">${inner}</g>`; return n === 1 && ghost > .5 && pop[2] > .5 ? `<g clip-path="url(#cut2)">${inner}</g>` : inner; };
      for (const n of order) { const [x, y, a, c] = win[n], gone = n ? 1 : 1 - e, alone = 1 - ease((pace - 2.4) / .5); group(sum * pop[n] * (n === 2 ? ghost : 1), behind(n, box4(x - a, y - c, 2 * a, 2 * c, 'pane') + (alone * gone > .01 ? `<g opacity="${(alone * gone).toFixed(3)}">${box4(x - a, y - c, 2 * a, head - 4, 'strip')}${word(x - a + 11, y - c + head / 2 + 3, names[n], 'start', 'on')}${n ? '' : word(x - a + 11, y - c + head + (big ? 22 : 14), '우병일', 'start', 'on name') + (big ? word(x - a + 11, y - c + head + 43, '남, 32세', 'start', 'on') : '')}</g>` : ''))); }
      const now3 = pace < 6.2 ? 1 : 2;
      // CT 뷰어를 고른 동안: 턱을 지나는 단면 두 장의 자리
      { const k = ease((pace - 3.5) / .6) * (1 - ease((pace - 5.9) / .4)), c = jawAt(.085, -.006 + .022 * Math.sin((pace - 3.5) * .9)), h = jawAt(.085, 0), x = h[0] + .03 * unit * Math.sin((pace - 3.5) * .65), a = .20 * unit, l = Math.max(h[0] - a, L + (big ? 86 : 72)), low = Math.min(h[1] + a * .8, T + 2 * fb - 32);
        group(sum * k, path(to([l, c[1]], [h[0] + a, c[1]]), 'hot') + path(to([x, h[1] - a * .8], [x, low]), 'hot') + word(l - 8, c[1] + 5, '수평 단면', 'end') + word(x, low + 20, '수직 단면', 'middle')); }
      group(sum * late, box4(L, T, 2 * fa, head, 'strip') + names.map((t, n) => word(L + 16 + n * tab, T + head / 2 + 5, t, 'start', n === now3 ? 'on' : 'off')).join('') + path(`M${L + 16 + now3 * tab} ${T + head - 1}h${big ? 52 : 44}`, 'hot thick'));
      // 환자 기록: 본인 차트. 고른 촬영이 가운데 화면에 뜬다
      const sx = R - side + pad, sy = win[0][1] + win[0][3] + pad, sw = side - 2 * pad, tx = sx + (big ? 12 : 8), g = big ? 25 : 19, y = [1.15, 2.1, 3, 4.35, 5.25, 6.6, 7.5].map((k) => sy + g * k), rule = (k) => `<path class="thin" d="M${sx} ${(sy + g * k).toFixed(1)}h${sw}"/>`, ctx = big ? 34 : 28;
      group(sum * late, box4(sx, sy, sw, g * 8.05, 'strip') + word(tx, y[0], '우병일', 'start', 'on name') + word(tx, y[1], '남, 32세', 'start', 'on') + word(tx, y[2], '뷰어 개발자', 'start', 'off') + rule(3.45) + word(tx, y[3], '증상', 'start', 'off') + word(tx, y[4], sw > 118 ? '1mm 오차에 예민' : '1mm에 예민', 'start', 'on') + rule(5.7) + word(tx, y[5], '촬영', 'start', 'off') + word(tx, y[6], 'CT', 'start', now3 === 1 ? 'on' : 'off') + word(tx + ctx, y[6], '세팔로', 'start', now3 === 2 ? 'on' : 'off') + path(`M${tx + (now3 === 1 ? 0 : ctx)} ${y[6] + 6}h${now3 === 1 ? 18 : big ? 40 : 36}`, 'hot'));
      const P = { 미간: [0, .655, .250], 코끝: [0, .508, .291], 코밑: [0, .463, .264], 윗입술: [0, .437, .269], 아랫입술: [0, .399, .262], 턱끝: [0, .345, .248] }, q = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, onHead(...p)]));
      const beyond = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], E = [beyond(q.코끝, q.턱끝, -.35), beyond(q.코끝, q.턱끝, 1.5)];
      const own = w; w = sum; group(sum * clamp(own * 4, 0, 1), path(to(...E), 'hot', part3(own, .2)) + path(to(q.미간, q.코밑, q.턱끝), '', part3(own, .5)) + Object.entries(q).map(([k, p], n) => { const o = part3(own, .3 + n * .08); return `<g opacity="${o.toFixed(3)}">${dot(p)}${few && ![0, 1, 5].includes(n) ? '' : word(p[0] - gap - 8, p[1] + 5, k, 'end') + path(to([p[0] - gap - 3, p[1]], [p[0] - 5, p[1]]))}</g>`; }).join('') + `<g opacity="${part3(own, .6).toFixed(3)}">${word(E[1][0] - 12, E[1][1] + 6, '심미선', 'end')}</g>`);
    }
    if (i === 4) {
      const a = onJaw(90.4, 30.2, -40.3), b = onJaw(90.4, 21.1, -40.7), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], narrow = innerWidth <= 860, e = [m[0] - (narrow ? .10 : .13) * unit, m[1] + (narrow ? .13 : .15) * unit], x = narrow ? Math.max(14, e[0] - 104) : e[0] - 132, c = onJaw(108.8, 48.6, -75), f = [c[0] + .40 * unit, c[1]], d = Math.hypot(30.2 - 21.1, .4);
      e[1] = Math.min(e[1], H - 62);
      const lead = (p, q, k) => path(to(p, q), 'halo', k) + path(to(p, q), '', k);
      group(w, lead(m, e, part(.4)) + path(to(a, b), 'hot thick', part(.3)) + dot(a, 3.5) + dot(b, 3.5) + `<g opacity="${part(.6).toFixed(3)}">${word(x, e[1] + 26, `${d.toFixed(1)}mm`, 'start', 'big')}${word(x, e[1] + 48, '뿌리와 신경관 사이')}</g>` + (narrow ? '' : lead(c, f, part(.5)) + dot(c, 3.5) + `<g opacity="${part(.7).toFixed(3)}">${word(f[0] + 10, f[1] + 5, '신경관')}</g>`));
    }
    if (i === 5) {
      const [x, y, a, b] = plate, l = x - a, t = y - b, e = y + b, cut = t + 2 * b * sweep, side = innerWidth > 860, h = x + a, c = 12;
      const corner = (p, q, sx, sy) => path(to([p, q + sy * c * 2], [p, q], [p + sx * c * 2, q]));
      group(w, corner(l - c, t - c, 1, 1) + corner(h + c, t - c, -1, 1) + corner(l - c, e + c, 1, -1) + corner(h + c, e + c, -1, -1) + path(to([l - c, cut], [h + c, cut]), 'hot')
        + `<g opacity="${clamp((cut - t) / 34, 0, 1).toFixed(3)}">${word(h + c + (side ? 12 : 7), Math.max(t + 14, cut - 14), '처리 후')}</g><g opacity="${clamp((e - cut) / 34, 0, 1).toFixed(3)}">${word(h + c + (side ? 12 : 7), Math.min(e - 4, cut + 26), '1/10 선량')}</g>`);
    }
    return out;
  };
  const reach = () => FIT.tall * unit * .32;   // 얼굴 겉면이 손끝을 따라오는 거리: 이만큼 끌면 1라디안

  const show = () => {
    const w = blend.uniforms; w.at.value.set(now[0] * ratio, (H - now[1]) * ratio); w.r.value = wide * unit * (.7 + .3 * now[2]) * ratio; w.open.value = now[2];
    renderer.setRenderTarget(null); renderer.clear(); renderer.render(paper, flat);
  };
  const step = (t) => {
    asked = 0; begin ||= t; const dt = clamp((t - last) / 16.7, .2, 4), s = (t - begin) / 1000; last = t;
    // 정한 장면까지 고른 속도로 간다. 6은 한 바퀴 더 돌아온 처음이다
    if (tour.turn) { at += 6 * tour.turn; tour.turn = 0; }
    const to = tour.at, gap = to - at, most = (auto ? .014 : .036) * Math.max(1, Math.abs(gap)) * dt; at += still ? gap : clamp(gap * (1 - .80 ** dt), -most, most); if (Math.abs(to - at) < 1e-3) at = to; if (at === 6) at = tour.at = 0;
    // 가만히 두면 한 장면씩 보여 주고 다음으로 넘어간다. 만지는 동안은 기다리고, 직접 넘긴 뒤에는 조금 더 오래 머문다
    const stop = held !== null || dive || tour.hint || tour.busy() || (at === 0 && mouse && spotAt(mouse)); if (tour.moved) { tour.moved = false; auto = false; clock = 0; rest = 5; }
    const hold = [7, 4.5, 5, 6, 4, 4.5][Math.round(at) % 6] + rest; if (!still && at === tour.at && !stop) clock += dt / 60; tour.mark(still ? 0 : clamp(clock / hold, 0, 1));
    if (clock > hold && at === tour.at && !stop) { clock = rest = 0; auto = true; tour.go(at + 1, true); }
    if (held === null) off *= still ? 0 : .90 ** dt;
    // 장면 사이의 가운데에서 고개를 돌리고, 장면에 닿으면 멈춰 있는다
    const i = clamp(Math.floor(at), 0, 5), near6 = Math.round(at), base = YAW[i] + (YAW[i + 1] - YAW[i]) * ease((at - i - .12) / .76), scene = near6 % 6, w = 1 - ease((Math.abs(at - near6) - .14) / .24);
    drift += ((still || at !== tour.at ? 0 : (scene === 3 ? 0 : scene === 4 ? .07 : .15) * (.5 - clamp(clock / hold, 0, 1))) - drift) * (1 - .97 ** dt);   // 머무는 동안에도 가던 쪽으로 천천히 돈다
    yaw = base + off + drift; fresh = true;
    const strength = (k) => (scene === k ? w : 0);
    if (scene !== seen3) { seen3 = scene; pace = 0; } if (still) pace = 99; else if (w > .5) pace += dt / 30;   // 한 장면의 설명은 4초 안에 끝낸다
    grid.value = strength(2); cut.value = .59 + (still ? .06 : .066 + .026 * Math.sin(pace * .9)); keep.value = scene === 3 ? 0 : FIT.ghost; 
    const q = turn(FIT.start[0], yaw);
    for (const g of stages) { g.pivot.quaternion.copy(q); g.pivot.scale.setScalar(1 - (innerWidth > 860 ? .17 : .24) * strength(3)); }
    outer.pivot.updateMatrixWorld();
    // 카메라가 머리의 어느 쪽을 보는지: 보이는 쪽 턱을 열고, 정면일수록 입을 남긴다
    v.set(0, 0, 1).applyQuaternion(aside.copy(q).invert()); const side = clamp(v.x * 1.8, -1, 1), face = clamp((v.z - .55) / .4, 0, 1);
    front.value = face * face * (3 - 2 * face);
    // 정면에서는 손을 댄 곳이 열린다. 아무도 만지지 않으면 턱과 머리가 번갈아 잠깐씩 열린다. 두부계측은 얼굴 전체, Dental CT는 턱
    const touch = held === null && mouse ? spotAt(mouse) : null, idle = still || at !== 0 || rest > 0 ? null : clock > .5 && clock < 2.8 ? 'jaw' : clock > 3.1 && clock < 6.4 ? 'mind' : null;
    const say = scene ? null : dive || touch || tour.hint || (held === null ? idle : null); box.classList.toggle('hot', !scene && !!touch);
    const want = scene === 3 || scene === 4 || (scene === 2 && pace > 1) || say === 'jaw', heart = jawAt(.085 * side, 0), on = touch === 'jaw' && (scene === 4 || !scene);
    const far = on ? Math.min(1, .03 * unit / (Math.hypot(mouse[0] - heart[0], mouse[1] - heart[1]) || 1)) : 0, pull = (i) => heart[i] + (mouse[i] - heart[i]) * far;   // 뼈가 없는 눈이나 목까지는 끌려가지 않는다
    const [x, y] = !want ? now : on ? [pull(0), pull(1)] : heart, k = still || now[2] < .04 ? 1 : 1 - .78 ** dt;
    now[0] += (x - now[0]) * k; now[1] += (y - now[1]) * k; now[2] += ((want ? w : 0) - now[2]) * (still ? 1 : 1 - .86 ** dt);
    if (dive) from ??= s; else from = null; const deep = dive ? ease((s - from) / 1.1) : 0;
    wide = scene === 3 ? 1.3 : scene === 4 ? .215 : .195 * (1 + deep * .35);
    thaw += clamp((say === 'mind' ? w : 0) - thaw, -.05 * dt, .03 * dt); if (still) thaw = say === 'mind' ? w : 0; melt.value = ease(thaw); mind.burst.value = dive === 'mind' ? deep : mind.burst.value * .9; mind.clock.value = still ? 0 : s; mind.size.value = ratio * unit / 800;
    const u = blend.uniforms, middleX = middle[0] / W, aim = scene === 1 && mouse ? mouse[0] / W : middleX + (still ? 0 : .13 * unit / W * Math.sin(s * .9)); wipe += (aim - wipe) * (still ? 1 : 1 - .85 ** dt);
    // 디텍터 패널: 턱을 가운데 두고, 위에서부터 영상이 정리된다. 손을 올리면 경계가 따라온다
    const inPlate = scene === 5 && mouse && held === null; sweep += ((inPlate ? clamp((mouse[1] - plate[1] + plate[3]) / (2 * plate[3]), 0, 1) : still ? .5 : ease((clock - .3) / 1.5)) - sweep) * (still ? 1 : 1 - .8 ** dt);
    desk = scene === 3 ? tiles() : null; u.desk.value = strength(3); if (desk) { const glass = (v, [x, y, a, b]) => v.set(x * ratio, (H - y) * ratio, a * ratio, b * ratio); glass(u.full.value, desk.full); desk.win.forEach((q, i) => glass(u.win.value[i], q)); u.pop.value.set(...desk.pop); u.ghost.value = desk.ghost; }
    { const big = innerWidth > 860, k = big ? .098 : .10, c = onHead(-.074, .602, .23); eyeAt = c; glassAt = [Math.min(middle[0] + (big ? .315 : .305) * unit, W - k * unit - 10), big ? middle[1] - .17 * unit : middle[1] - .20 * unit, k * unit]; u.zoom.value = strength(1) * ease((pace - .5) / .6); u.lens.value.set(glassAt[0] * ratio, (H - glassAt[1]) * ratio, glassAt[2] * ratio, 2.2); u.eye.value.set(c[0] * ratio, (H - c[1]) * ratio); u.size.value.set(layer[0].width, layer[0].height); }
    u.xray.value = strength(5); u.clean.value = sweep; u.dot1.value = Math.max(1, Math.round(2 * ratio)); mid.value = camera.position.z;
    { const c = onHead(0, .412, .10), wideView = innerWidth > 860; plate = [c[0], c[1], (wideView ? .26 : .25) * unit, .158 * unit]; u.plate.value.set(plate[0] * ratio, (H - plate[1]) * ratio, plate[2] * ratio, plate[3] * ratio); }
    u.dull.value = strength(1); u.line.value = wipe * W * ratio; u.time.value = still ? 0 : s; u.px.value.set(.011 * unit / W, .011 * unit / H);
    if (fresh) {
      const draw = (target, ...list) => { renderer.setRenderTarget(target); renderer.clear(); list.forEach((g, i) => { if (i) renderer.clearDepth(); renderer.render(g.scene, camera); }); };
      draw(layer[0], outer); if (thaw > .001) renderer.render(mind.scene, camera);
      // 속은 열려 있을 때만 그린다. 치아를 먼저, 그 위에 뼈의 가장 앞면 한 겹만. 겹겹이 쌓이면 탁해진다
      if (now[2] > .004) { renderer.setRenderTarget(layer[1]); renderer.clear(); renderer.render(dark.scene, camera); renderer.clearDepth(); renderer.render(teeth.scene, camera); renderer.render(veil.scene, camera); renderer.render(bone.scene, camera); renderer.render(mouth.scene, camera); }
      if (strength(5) > .001 || (strength(3) > .001 && desk.ghost > 0)) draw(layer[2], film);
      fresh = false;
    }
    show(); board.innerHTML = drawn(w, scene); canvas.dataset.ready = 1;
    if (seen && !still) ask(); else if (held !== null || at !== to) ask();
  };
  const ask = () => { asked ||= requestAnimationFrame(step); };
  const spot = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.x, e.clientY - r.y]; };
  const near = ([x, y]) => Math.abs(x - middle[0]) < FIT.tall * unit * .46;
  // 만질 수 있는 두 곳: 턱 둘레와 눈썹 위
  const spotAt = (p) => { const j = jawAt(0, .01); if (Math.hypot(p[0] - j[0], (p[1] - j[1]) * 1.15) < .16 * unit) return 'jaw'; const b = onHead(0, .69, .1), t = onHead(0, .93, 0); return p[1] < b[1] && p[1] > t[1] && Math.abs(p[0] - b[0]) < .20 * unit ? 'mind' : null; };

  let start = [0, 0, 0];
  tour.dive = (name) => { if (dive) return; if (still) return tour.visit(name); if (Math.round(at) % 6) tour.go(0); dive = name; ask(); setTimeout(() => tour.visit(name), 950); setTimeout(() => { dive = null; mouse = null; ask(); }, 3400); };
  box.addEventListener('pointerdown', (e) => { if (e.button) return; clearTimeout(stay); const p = spot(e); if (!near(p)) return; mouse = p; held = p[0]; start = [...p, e.timeStamp]; box.setPointerCapture(e.pointerId); box.classList.add('held'); ask(); });
  addEventListener('pointermove', (e) => {
    if (held !== null) { mouse = spot(e); off += (mouse[0] - held) / reach(); held = mouse[0]; ask(); }
    else if (e.pointerType === 'mouse' && box.parentElement.contains(e.target)) { const p = spot(e); mouse = near(p) && p[1] < H ? p : null; ask(); }
  });
  // 충분히 돌리고 놓으면 다음(왼쪽으로)이나 이전(오른쪽으로) 장면으로, 아니면 제자리로 돌아온다. 끌지 않고 누르면 그곳의 이야기로 간다
  const drop = (e, moved = true) => {
    if (held === null) return; held = null; box.classList.remove('held'); const p = spot(e), tap = Math.hypot(p[0] - start[0], p[1] - start[1]) < 7 && e.timeStamp - start[2] < 500, place = spotAt(p);
    if (moved && tap && place && tour.at % 6 === 0) tour.dive(place); else if (moved && Math.abs(off) > .30) tour.go((tour.at % 6) - Math.sign(off));
    if (e.pointerType !== 'mouse') stay = setTimeout(() => { mouse = null; ask(); }, 1200); ask();
  };
  box.addEventListener('pointerup', (e) => drop(e)); box.addEventListener('pointercancel', (e) => drop(e, false)); tour.wake = () => ask();
  box.parentElement.addEventListener('pointerleave', () => { if (held === null) { mouse = null; ask(); } });
  canvas.addEventListener('webglcontextlost', () => { box.classList.remove('live'); });

  new ResizeObserver(() => { fit(); ask(); }).observe(box); new IntersectionObserver((l) => { seen = l.at(-1).isIntersecting; if (seen) ask(); }).observe(box);
  fit(); board.before(canvas); step(performance.now()); box.classList.add('live');
  if (location.hash === '#shot') window.__face = { FIT, spots: () => ({ jaw: jawAt(0, 0), mind: onHead(0, .80, .1) }), get yaw() { return yaw; }, get clock() { return clock; }, set clock(v) { clock = v; }, get at() { return at; } };
}
open(document.getElementById('face')).catch((e) => console.warn('3D 열기 실패, 정지 그림으로 대체', e.message));
