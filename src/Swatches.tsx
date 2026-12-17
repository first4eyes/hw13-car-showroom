interface Props {
  title: string
  options: { name: string; hex: string }[]
  value: string
  onChange: (hex: string) => void
}

/** Ряд кнопок с цветами. Используется и для кузова, и для дисков. */
export default function Swatches({ title, options, value, onChange }: Props) {
  const current = options.find((option) => option.hex === value)?.name
  return (
    <fieldset>
      <legend>{title}: {current}</legend>
      {options.map((option) => (
        <button
          key={option.hex} type="button" title={option.name} aria-label={option.name}
          aria-pressed={option.hex === value} style={{ backgroundColor: option.hex }}
          onClick={() => onChange(option.hex)}
        />
      ))}
    </fieldset>
  )
}
