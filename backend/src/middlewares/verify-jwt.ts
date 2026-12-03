import { FastifyReply, FastifyRequest } from "fastify";
import { verify } from "jsonwebtoken";
import { JWT_SECRET } from "../lib/env";

export async function verifyJwt(request: FastifyRequest, reply: FastifyReply) {
  const authHeader = request.headers.authorization;

  if (!authHeader) {
    return reply.status(401).send({ message: 'Token missing.' });
  }

  const [, token] = authHeader.split(' ');

  try {
    const decoded = verify(token, JWT_SECRET);
    // @ts-ignore
    request.user = decoded; 
    
  } catch (err) {
    return reply.status(401).send({ message: 'Invalid token.' });
  }
}