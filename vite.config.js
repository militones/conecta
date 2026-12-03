import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base: './' faz o site funcionar em https://usuario.github.io/nome-do-repo/
export default defineConfig({
  plugins: [react()],
  base: './',
})
