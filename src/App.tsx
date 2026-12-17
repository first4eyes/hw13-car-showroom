import { useEffect, useRef, useState } from 'react'
import { createShowroom, type CarSettings, type Showroom, type ViewName } from './showroom'
import Swatches from './Swatches'

const PAINTS = [
  { name: 'Иссык-Куль', hex: '#1f6f78' },
  { name: 'Мак', hex: '#b3261e' },
  { name: 'Облепиха', hex: '#e08a12' },
  { name: 'Ночь', hex: '#1b2233' },
  { name: 'Ледник', hex: '#e6ebec' },
]

const RIMS = [
  { name: 'Серебро', hex: '#c9ced2' },
  { name: 'Графит', hex: '#33373b' },
  { name: 'Бронза', hex: '#a9783f' },
]

const VIEWS: { id: ViewName; label: string }[] = [
  { id: 'corner', label: 'Общий вид' },
  { id: 'front', label: 'Спереди' },
  { id: 'side', label: 'Сбоку' },
  { id: 'back', label: 'Сзади' },
]

const SPECS = [
  ['Тип', 'Электрический хэтчбек'],
  ['Мощность', '150 кВт'],
  ['Запас хода', '430 км'],
  ['0–100 км/ч', '7,4 с'],
  ['Мест', '5'],
]

const INITIAL: CarSettings = {
  paint: PAINTS[0].hex,
  rims: RIMS[0].hex,
  headlights: false,
  evening: false,
  autoRotate: false,
}

export default function App() {
  const stageRef = useRef<HTMLDivElement>(null)
  const showroomRef = useRef<Showroom | null>(null)
  const [settings, setSettings] = useState(INITIAL)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [progress, setProgress] = useState(0)

  // Создаём сцену один раз и очищаем её при размонтировании
  useEffect(() => {
    if (!stageRef.current) return
    const showroom = createShowroom(stageRef.current, {
      onProgress: setProgress,
      onReady: () => setStatus('ready'),
      onError: () => setStatus('error'),
    })
    showroomRef.current = showroom
    return () => showroom.dispose()
  }, [])

  // Любое изменение настроек передаём в сцену
  useEffect(() => showroomRef.current?.apply(settings), [settings])

  const update = (patch: Partial<CarSettings>) => setSettings((old) => ({ ...old, ...patch }))

  const showView = (view: ViewName) => {
    update({ autoRotate: false })
    showroomRef.current?.showView(view)
  }

  return (
    <div className={settings.evening ? 'page evening' : 'page'}>
      <main>
        <div ref={stageRef} className="canvas" />
        <div className="title">
          <h1>Жорго</h1>
          <p>Городской электромобиль, концепт</p>
        </div>
        {status === 'loading' && <p className="status" role="status">Выкатываем машину… {progress}%</p>}
        {status === 'error' && <p className="status" role="alert">Модель не загрузилась. Обновите страницу.</p>}
        <nav aria-label="Ракурс">
          {VIEWS.map((view) => (
            <button key={view.id} type="button" onClick={() => showView(view.id)}>{view.label}</button>
          ))}
        </nav>
      </main>

      <aside>
        <Swatches title="Кузов" options={PAINTS} value={settings.paint} onChange={(paint) => update({ paint })} />
        <Swatches title="Диски" options={RIMS} value={settings.rims} onChange={(rims) => update({ rims })} />

        <label className="check">
          <input type="checkbox" checked={settings.headlights} onChange={(e) => update({ headlights: e.target.checked })} />
          Включить фары
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.evening} onChange={(e) => update({ evening: e.target.checked })} />
          Вечернее освещение
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.autoRotate} onChange={(e) => update({ autoRotate: e.target.checked })} />
          Вращать автоматически
        </label>

        <h2>Характеристики</h2>
        <dl>
          {SPECS.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
        <p className="hint">Машину можно вращать мышью или пальцем и приближать.</p>
      </aside>
    </div>
  )
}
