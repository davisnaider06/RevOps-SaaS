// Segredo único do JWT. Em produção é obrigatório: sem ele, qualquer um forja token.
const fromEnv = process.env.JWT_SECRET
if (!fromEnv && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET não definido. Configure a variável de ambiente antes de subir em produção.')
}
if (!fromEnv) console.warn('[RevOps] JWT_SECRET não definido: usando segredo de DESENVOLVIMENTO.')
export const JWT_SECRET = fromEnv || 'dev-only-revops-secret'
export const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000'
export const IS_PROD = process.env.NODE_ENV === 'production'
