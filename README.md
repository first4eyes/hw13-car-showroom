# Жорго — 3D-автосалон

ДЗ 13: React, TypeScript, Three.js. Автомобиль и его характеристики вымышленные.

- `scripts/build-model.mjs` строит модель машины и сохраняет её в `public/car.glb`
- `src/showroom.ts` — сцена: камера, ракурсы, свет, тени, загрузка модели
- `src/App.tsx` — панель: цвет кузова и дисков, фары, освещение, характеристики

```bash
npm install
npm run dev
```

При push в `main` GitHub Actions собирает проект и публикует его на GitHub Pages.
