import 'dotenv/config'
import fastify from 'fastify'
import cors from '@fastify/cors'
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod'
import { authRoutes } from './routes/auth'
import {z} from 'zod'
import { notificationsRoutes } from './routes/notifications'
import { tasksRoutes } from './routes/tasks'
import fastifyJwt from '@fastify/jwt'
import rateLimit from '@fastify/rate-limit'
import { JWT_SECRET, FRONTEND_URL } from './lib/env'

const app = fastify()

app.register(cors, {
  origin: FRONTEND_URL.split(',').map((u) => u.trim()),
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH']
})

app.register(fastifyJwt, {
  secret: JWT_SECRET,
})

import { profileRoutes } from './routes/profile'
import { projectsRoutes } from './routes/projects'
import { financialRoutes } from './routes/financial'
import { clientsRoutes } from './routes/clients'
import { passwordRoutes } from './routes/password'
import { settingsRoutes } from './routes/settings'
import { crmRoutes } from './routes/crm'
import { portalRoutes } from './routes/portal'
import { productsRoutes } from './routes/products'

// zod
app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

// Limite global; login, cadastro e senha têm limite próprio mais baixo nas rotas.
app.register(rateLimit, { max: 300, timeWindow: '1 minute' })

app.register(profileRoutes)
app.register(authRoutes)
app.register(projectsRoutes)
app.register(financialRoutes)
app.register(clientsRoutes)
app.register(passwordRoutes)
app.register(settingsRoutes)
app.register(crmRoutes)
app.register(portalRoutes)
app.register(productsRoutes)
app.register(notificationsRoutes)
app.register(tasksRoutes)

// Health Check
app.get('/', async () => {
  return { message: 'API RevOps está rodando!' }
})

// Subir o servidor
app.listen({ 
  host: '0.0.0.0', 
  port: process.env.PORT ? Number(process.env.PORT) : 3333 
}).then((address) => {
  console.log(`🔥 Servidor HTTP rodando em ${address}`)
})