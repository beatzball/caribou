import { defineEventHandler, sendRedirect } from 'nitro/h3'

export default defineEventHandler((event) => sendRedirect(event, '/home', 301))
