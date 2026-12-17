import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export interface CarSettings {
  paint: string
  rims: string
  headlights: boolean
  evening: boolean
  autoRotate: boolean
}

// Куда переезжает камера для каждого ракурса
const VIEWS = {
  corner: [4.4, 1.9, 4.6],
  front: [6.4, 1.3, 0],
  side: [0, 1.3, 6.4],
  back: [-5.2, 1.9, -3.6],
} satisfies Record<string, [number, number, number]>

export type ViewName = keyof typeof VIEWS

export interface Showroom {
  apply: (settings: CarSettings) => void
  showView: (view: ViewName) => void
  dispose: () => void
}

interface Handlers {
  onProgress: (percent: number) => void
  onReady: () => void
  onError: () => void
}

/** Вся работа с Three.js находится здесь, React только передаёт настройки. */
export function createShowroom(container: HTMLElement, handlers: Handlers): Showroom {
  let disposed = false
  let settings: CarSettings | null = null
  let cameraGoal: THREE.Vector3 | null = null

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const background = new THREE.Color()
  scene.background = background
  const fog = new THREE.Fog(0xffffff, 11, 24)
  scene.fog = fog

  // Окружение даёт отражения на кузове и стёклах
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room, 0.03)
  scene.environment = environment.texture
  room.dispose()
  pmrem.dispose()

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60)
  camera.position.set(...VIEWS.corner)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, 0.6, 0)
  controls.enableDamping = true
  controls.enablePan = false
  controls.autoRotateSpeed = 1.2
  controls.minDistance = 3.6
  controls.maxDistance = 11
  controls.maxPolarAngle = Math.PI / 2 - 0.05 // камера не уходит под пол
  // Если человек сам взялся за модель, прекращаем переезд камеры
  controls.addEventListener('start', () => (cameraGoal = null))

  const sun = new THREE.DirectionalLight(0xffffff, 2.2)
  sun.position.set(3, 7, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 5
  sun.shadow.camera.left = sun.shadow.camera.bottom = -4
  sun.shadow.camera.right = sun.shadow.camera.top = 4
  scene.add(sun)

  const floorMaterial = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), floorMaterial)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const podiumMaterial = new THREE.MeshStandardMaterial({ roughness: 0.55 })
  const podium = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.95, 0.1, 96), podiumMaterial)
  podium.position.y = 0.05
  podium.receiveShadow = true
  scene.add(floor, podium)

  // Свет фар
  const beams = [0.62, -0.62].map((z) => {
    const beam = new THREE.SpotLight(0xfff3dc, 0, 14, 0.5, 0.7, 1.3)
    beam.position.set(2.15, 0.65, z)
    beam.target.position.set(7, 0, z * 1.6)
    scene.add(beam, beam.target)
    return beam
  })

  const materials = new Map<string, THREE.MeshStandardMaterial>()

  const apply = (next: CarSettings) => {
    settings = next
    controls.autoRotate = next.autoRotate
    if (next.autoRotate) cameraGoal = null

    background.set(next.evening ? '#15202b' : '#d8e0e2')
    fog.color.copy(background)
    floorMaterial.color.set(next.evening ? '#22303d' : '#c3ced1')
    podiumMaterial.color.set(next.evening ? '#33424f' : '#eef1f1')
    sun.intensity = next.evening ? 0.35 : 2.2
    scene.environmentIntensity = next.evening ? 0.3 : 0.75

    beams.forEach((beam) => (beam.intensity = next.headlights ? 60 : 0))
    const glow = next.headlights ? 2.5 : 0
    for (const name of ['Headlight', 'Taillight']) {
      const lamp = materials.get(name)
      if (lamp) lamp.emissiveIntensity = glow
    }
    materials.get('Paint')?.color.set(next.paint)
    materials.get('Rim')?.color.set(next.rims)
  }

  new GLTFLoader().load(
    `${import.meta.env.BASE_URL}car.glb`,
    ({ scene: car }) => {
      if (disposed) return
      car.position.y = 0.1 // ставим на подиум
      car.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        object.castShadow = true
        object.receiveShadow = true
        const material = object.material as THREE.MeshStandardMaterial
        materials.set(material.name, material)
      })
      scene.add(car)
      if (settings) apply(settings)
      handlers.onReady()
    },
    ({ loaded, total }) => {
      if (!disposed && total) handlers.onProgress(Math.min(100, Math.round((loaded / total) * 100)))
    },
    (error) => {
      console.error('Не удалось загрузить модель', error)
      if (!disposed) handlers.onError()
    },
  )

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container
    if (!width || !height) return
    camera.aspect = width / height
    // На узком экране увеличиваем угол обзора, чтобы машина помещалась целиком
    camera.fov = Math.min(62, Math.max(36, 46 / camera.aspect))
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()

  let lastTime = 0
  renderer.setAnimationLoop((time) => {
    const delta = Math.min(0.1, (time - lastTime) / 1000)
    lastTime = time
    if (cameraGoal) {
      // Двигаемся по дуге вокруг машины, чтобы не проезжать сквозь неё
      const offset = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
      const goal = new THREE.Spherical().setFromVector3(cameraGoal.clone().sub(controls.target))
      const turn = Math.atan2(Math.sin(goal.theta - offset.theta), Math.cos(goal.theta - offset.theta))
      const step = 1 - Math.exp(-5 * delta)
      offset.theta += turn * step
      offset.phi += (goal.phi - offset.phi) * step
      offset.radius += (goal.radius - offset.radius) * step
      camera.position.setFromSpherical(offset).add(controls.target)
      if (camera.position.distanceTo(cameraGoal) < 0.01) cameraGoal = null
    }
    controls.update()
    renderer.render(scene, camera)
  })

  const dispose = () => {
    disposed = true
    renderer.setAnimationLoop(null)
    observer.disconnect()
    controls.dispose()
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      ;(object.material as THREE.Material).dispose()
    })
    environment.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  return { apply, showView: (view) => (cameraGoal = new THREE.Vector3(...VIEWS[view])), dispose }
}
