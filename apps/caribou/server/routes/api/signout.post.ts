import { defineEventHandler, setResponseStatus } from 'nitro/h3'

export default defineEventHandler((event) => {
  setResponseStatus(event, 204)
  return ''
})
