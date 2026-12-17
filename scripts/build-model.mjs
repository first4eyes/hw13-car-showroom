// Строит модель вымышленного автомобиля и сохраняет её в public/car.glb.
// Запуск: npm run model. Нос машины смотрит вдоль оси +X, размеры в метрах.
import { writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'

// GLTFExporter рассчитан на браузер, в Node нет FileReader
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer
      this.onloadend?.()
    })
  }
}

const material = (name, color, metalness, roughness, emissive = 0) => {
  const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, side: THREE.DoubleSide })
  m.name = name
  return m
}
const M = {
  paint: material('Paint', 0x1f6f78, 0.45, 0.28),
  glass: material('Glass', 0x11181d, 0.2, 0.06),
  trim: material('Trim', 0x17191b, 0.1, 0.65),
  tire: material('Tire', 0x1c1c1d, 0, 0.9),
  rim: material('Rim', 0xc9ced2, 0.85, 0.28),
  headlight: material('Headlight', 0xf4f8ff, 0, 0.2, 0xffffff),
  taillight: material('Taillight', 0xa3121a, 0, 0.3, 0xff1a22),
}

const car = new THREE.Group()
car.name = 'Car'
const add = (geometry, mat, x = 0, y = 0, z = 0, parent = car) => {
  const mesh = new THREE.Mesh(geometry, mat)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

/** Плавная кривая через точки [x, y] без выбросов (монотонный кубический сплайн). */
function curve(points) {
  const n = points.length
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]))
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0]
    if (i === n - 1) return slope[n - 2]
    const [a, b] = [slope[i - 1], slope[i]]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (x) => {
    let i = 0
    while (i < n - 2 && x > points[i + 1][0]) i++
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const h = x1 - x0
    const t = Math.min(1, Math.max(0, (x - x0) / h))
    return y0 * (1 + 2 * t) * (1 - t) ** 2 + h * tangent[i] * t * (1 - t) ** 2
      + y1 * t * t * (3 - 2 * t) + h * tangent[i + 1] * t * t * (t - 1)
  }
}

const WHEELS_X = [1.32, -1.3]
const WHEEL_RADIUS = 0.35
const ARCH_RADIUS = 0.42
const FRONT = 2.1
const REAR = -2.06
const SILL = 0.22

// --- Форма кузова: поверхность задаётся точкой x вдоль машины и u поперёк (0 — порог, 1 — середина верха)
const bodyTop = curve([[REAR, 0.74], [-1.95, 0.9], [-1.6, 0.97], [-0.8, 0.96], [0.4, 0.93], [1.1, 0.87], [1.7, 0.76], [1.98, 0.65], [FRONT, 0.52]])
const bodyWidth = curve([[REAR, 0.7], [-1.9, 0.82], [-1.4, 0.9], [-0.3, 0.87], [0.5, 0.87], [1.35, 0.9], [1.85, 0.8], [FRONT, 0.62]])

const lowerEdge = (x) => {
  const wheel = WHEELS_X.find((center) => Math.abs(x - center) < ARCH_RADIUS)
  return wheel === undefined ? SILL : Math.max(SILL, WHEEL_RADIUS + Math.sqrt(ARCH_RADIUS ** 2 - (x - wheel) ** 2))
}
const SIDE = 0.35 // доля u, которая приходится на ровную боковину
const body = (x, v) => {
  const top = bodyTop(x)
  const width = bodyWidth(x)
  const bend = SILL + (top - SILL) * 0.45
  const low = lowerEdge(x)
  // находим u, с которого начинается видимая часть (над колесом боковина короче)
  const start = low <= bend
    ? (SIDE * (low - SILL)) / (bend - SILL)
    : SIDE + (1 - SIDE) * (Math.asin(Math.min(1, ((low - bend) / (top - bend)) ** 1.7)) / (Math.PI / 2))
  const u = start + (1 - start) * v
  if (u <= SIDE) {
    const t = u / SIDE
    return new THREE.Vector3(x, SILL + (bend - SILL) * t, width * (0.955 + 0.045 * Math.sin((t * Math.PI) / 2)))
  }
  const angle = ((u - SIDE) / (1 - SIDE)) * (Math.PI / 2)
  return new THREE.Vector3(x, bend + (top - bend) * Math.sin(angle) ** (1 / 1.7), width * Math.cos(angle) ** (1 / 1.7))
}

// --- Форма кабины
const CABIN = [-1.86, 1.02]
const cabinTop = curve([[CABIN[0], 0.92], [-1.5, 1.14], [-1.1, 1.33], [-0.6, 1.42], [-0.1, 1.43], [0.25, 1.36], [0.65, 1.12], [CABIN[1], 0.88]])
const cabinWidth = curve([[CABIN[0], 0.62], [-1.2, 0.76], [-0.3, 0.8], [0.4, 0.79], [CABIN[1], 0.68]])
const cabin = (x, v) => {
  const base = 0.84
  const angle = v * (Math.PI / 2)
  const height = Math.sin(angle) ** 0.7
  const lean = 1 - 0.17 * height // окна наклонены внутрь
  return new THREE.Vector3(x, base + (cabinTop(x) - base) * height, cabinWidth(x) * lean * Math.cos(angle) ** 0.5)
}

const range = (from, to, count) => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)

/** Сетка по поверхности. pick(x, v) выбирает материал для каждой клетки, offset приподнимает деталь. */
function surface(shape, xs, vs, pick, offset = 0) {
  for (const side of [1, -1]) {
    const positions = []
    for (const x of xs) {
      for (const v of vs) {
        const point = shape(x, v)
        if (offset) {
          const dx = shape(x + 1e-3, v).sub(shape(x - 1e-3, v))
          const dv = shape(x, Math.min(1, v + 1e-3)).sub(shape(x, Math.max(0, v - 1e-3)))
          point.addScaledVector(dx.cross(dv).normalize(), offset)
        }
        positions.push(point.x, point.y, point.z * side)
      }
    }
    const faces = new Map()
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = 0; j < vs.length - 1; j++) {
        const mat = pick((xs[i] + xs[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)
        const a = i * vs.length + j
        const b = a + vs.length
        const quad = side === 1 ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1]
        if (!faces.has(mat)) faces.set(mat, [])
        faces.get(mat).push(...quad)
      }
    }
    // Нормали считаем по всей сетке, чтобы на границе стекла и металла не было излома
    const whole = new THREE.BufferGeometry()
    whole.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    whole.setIndex([...faces.values()].flat())
    whole.computeVertexNormals()
    for (const [mat, index] of faces) {
      const part = whole.clone()
      part.setIndex(index)
      add(part, mat)
    }
  }
}

// Кузов. Вокруг колёс точки ставим чаще, чтобы арки были круглыми
const bodyXs = range(REAR, FRONT, 90)
for (const center of WHEELS_X) {
  for (const angle of range(0, Math.PI, 40)) bodyXs.push(center + Math.cos(angle) * (ARCH_RADIUS - 1e-4))
  bodyXs.push(center - ARCH_RADIUS - 1e-4, center + ARCH_RADIUS + 1e-4)
}
bodyXs.sort((a, b) => a - b)
const cleanXs = bodyXs.filter((x, i) => i === 0 || x - bodyXs[i - 1] > 5e-5)
surface(body, cleanXs, range(0, 1, 36), () => M.paint)

// Передняя и задняя стенки
for (const x of [FRONT, REAR]) {
  const edge = range(0, 1, 36).map((v) => body(x, v))
  const outline = [...edge, ...edge.slice(0, -1).reverse().map((p) => new THREE.Vector3(p.x, p.y, -p.z))]
  const wall = new THREE.ShapeGeometry(new THREE.Shape(outline.map((p) => new THREE.Vector2(p.z, p.y))))
  const mesh = add(wall, M.paint, x, 0, 0)
  mesh.rotation.y = Math.PI / 2
  if (x === REAR) mesh.rotation.y = -Math.PI / 2
}

// Кабина: внизу боковые окна, выше стойки и рама крыши, сверху лобовое стекло, крыша и заднее стекло
const cabinXs = [...range(CABIN[0], -1.12, 14), ...range(-1.12, -0.42, 12).slice(1), ...range(-0.42, -0.34, 2).slice(1), ...range(-0.34, 0.2, 10).slice(1), ...range(0.2, CABIN[1], 16).slice(1)]
const cabinVs = [...range(0, 0.5, 14), ...range(0.5, 0.62, 5).slice(1), ...range(0.62, 1, 12).slice(1)]
surface(cabin, cabinXs, cabinVs, (x, v) => {
  if (v > 0.62) return x > 0.2 || x < -1.12 ? M.glass : M.paint
  if (v > 0.5) return M.paint
  const pillar = (x > -0.42 && x < -0.34) || x < -1.35
  return pillar ? M.paint : M.glass
})

// Швы дверей и капота, ручки, фары: тонкие накладки поверх кузова
const DOOR = [0.04, 0.72]
for (const x of [0.78, -0.38]) surface(body, [x - 0.005, x + 0.005], range(...DOOR, 16), () => M.trim, 0.002)
surface(body, range(-0.84, 0.78, 40), [0.06, 0.068], () => M.trim, 0.002)
for (const x of [0.02, -0.72]) surface(body, range(x - 0.1, x + 0.1, 6), range(0.6, 0.625, 2), () => M.trim, 0.012)
surface(body, range(1.84, 2.05, 12), range(0.5, 0.6, 5), () => M.headlight, 0.006)
surface(body, range(-2.04, -1.86, 12), range(0.52, 0.62, 5), () => M.taillight, 0.006)

// Передок и корма
add(new THREE.BoxGeometry(0.02, 0.12, 0.86), M.trim, FRONT + 0.004, 0.31, 0)
add(new THREE.BoxGeometry(0.02, 0.016, 0.96), M.headlight, FRONT + 0.004, 0.45, 0)
add(new THREE.BoxGeometry(0.02, 0.03, 1.1), M.taillight, REAR - 0.004, 0.64, 0)
add(new THREE.BoxGeometry(0.02, 0.13, 0.95), M.trim, REAR - 0.004, 0.31, 0)
add(new THREE.BoxGeometry(0.012, 0.1, 0.46), M.rim, REAR - 0.01, 0.48, 0)

// Днище закрывает просвет под кузовом
add(new THREE.BoxGeometry(3.5, 0.4, 1.16), M.trim, 0, 0.42, 0)
add(new THREE.BoxGeometry(1.74, 0.12, 1.66), M.trim, 0.01, 0.24, 0)

// Зеркала
for (const side of [1, -1]) {
  const mirror = add(new THREE.SphereGeometry(0.1, 24, 16), M.paint, 0.58, 1.0, side * 0.87)
  mirror.scale.set(0.65, 0.7, 1.05)
  add(new THREE.BoxGeometry(0.05, 0.03, 0.2), M.trim, 0.58, 0.96, side * 0.74)
}

// Колёса и окантовка арок
const tireProfile = [[0.235, -0.1], [0.32, -0.112], [0.345, -0.09], [0.35, 0], [0.345, 0.09], [0.32, 0.112], [0.235, 0.1]]
for (const x of WHEELS_X) {
  for (const side of [1, -1]) {
    // Окантовка идёт точно по нижнему краю кузова над колесом
    const arch = range(0, Math.PI, 40).map((angle) => {
      const point = body(x + Math.cos(angle) * (ARCH_RADIUS - 1e-4), 0)
      return new THREE.Vector3(point.x, point.y, point.z * side)
    })
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch), 60, 0.018, 10), M.trim)

    const wheel = new THREE.Group()
    wheel.name = 'Wheel'
    wheel.position.set(x, WHEEL_RADIUS, side * 0.77)
    wheel.rotation.x = (side * Math.PI) / 2 // ось цилиндра направляем наружу
    car.add(wheel)
    add(new THREE.LatheGeometry(tireProfile.map(([r, y]) => new THREE.Vector2(r, y)), 56), M.tire, 0, 0, 0, wheel)
    add(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 48, 1, true), M.rim, 0, 0, 0, wheel)
    add(new THREE.CylinderGeometry(0.235, 0.235, 0.02, 48), M.trim, 0, 0.0, 0, wheel)
    const ring = add(new THREE.TorusGeometry(0.235, 0.012, 10, 56), M.rim, 0, 0.09, 0, wheel)
    ring.rotation.x = Math.PI / 2
    add(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 24), M.rim, 0, 0.05, 0, wheel)
    for (let i = 0; i < 7; i++) {
      const spoke = new THREE.Group()
      spoke.rotation.y = (i * Math.PI * 2) / 7
      wheel.add(spoke)
      add(new THREE.BoxGeometry(0.2, 0.025, 0.036), M.rim, 0.135, 0.078, 0, spoke)
    }
  }
}

const glb = await new GLTFExporter().parseAsync(car, { binary: true })
writeFileSync(new URL('../public/car.glb', import.meta.url), Buffer.from(glb))
console.log(`car.glb: ${(glb.byteLength / 1024).toFixed(0)} KB`)
