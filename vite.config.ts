import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base: './' нужен, чтобы сайт работал в подпапке GitHub Pages
export default defineConfig({ base: './', plugins: [react()] })
