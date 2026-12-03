import { FastifyInstance } from "fastify";
import { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { verifyJwt } from "../middlewares/verify-jwt";

export async function productsRoutes(app: FastifyInstance) {
  app.addHook('onRequest', verifyJwt);

  app.withTypeProvider<ZodTypeProvider>().get('/products', async (request, reply) => {
    // @ts-ignore
    const { organizationId } = request.user;

    const products = await prisma.product.findMany({
      where: { organizationId },
      orderBy: { name: 'asc' }
    });

    return products;
  });

  app.withTypeProvider<ZodTypeProvider>().post('/products', {
    schema: {
      body: z.object({
        name: z.string(),
        price: z.number(),
        costPrice: z.number().optional(),
        type: z.enum(['GOOD', 'SERVICE']),
        stockQuantity: z.number().optional(), // Só se for GOOD
      })
    }
  }, async (request, reply) => {
    const { name, price, costPrice, type, stockQuantity } = request.body;
    // @ts-ignore
    const { organizationId } = request.user;

    await prisma.product.create({
      data: {
        name,
        price,
        costPrice,
        type,
        // Se for serviço, estoque é sempre 0. Se for produto, usa o valor ou 0.
        stockQuantity: type === 'SERVICE' ? 0 : (stockQuantity || 0),
        organizationId
      }
    });

    return reply.status(201).send({ message: 'Produto cadastrado!' });
  });

  app.withTypeProvider<ZodTypeProvider>().patch('/products/:id/stock', {
    schema: {
      params: z.object({ id: z.string().uuid() }),
      body: z.object({ quantity: z.number() }) // Nova quantidade
    }
  }, async (request, reply) => {
    const { id } = request.params;
    const { quantity } = request.body;
    // @ts-ignore
    const { organizationId } = request.user;

    await prisma.product.updateMany({
      where: { id, organizationId },
      data: { stockQuantity: quantity }
    });

    return reply.status(204).send();
  });
  

  app.withTypeProvider<ZodTypeProvider>().delete('/products/:id', {
      schema: { params: z.object({ id: z.string().uuid() }) }
  }, async (request, reply) => {
      const { id } = request.params;
      // @ts-ignore
      const { organizationId } = request.user;

      await prisma.product.deleteMany({
          where: { id, organizationId }
      });
      
      return reply.status(204).send();
  });

  app.withTypeProvider<ZodTypeProvider>().post('/products/checkout', {
    schema: {
      body: z.object({
        items: z.array(z.object({
          productId: z.string().uuid(),
          quantity: z.number().min(1)
        })),
        clientId: z.string().uuid().optional(), // Cliente é opcional no balcão
        paymentMethod: z.string().default("Dinheiro") // Ex: Pix, Cartão
      })
    }
  }, async (request, reply) => {
    const { items, clientId, paymentMethod } = request.body;
    // @ts-ignore
    const { organizationId } = request.user;

    // Cliente (opcional) precisa ser da mesma empresa
    if (clientId) {
      const client = await prisma.client.findFirst({ where: { id: clientId, organizationId } });
      if (!client) return reply.status(400).send({ message: 'Cliente inválido.' });
    }

    try {
      await prisma.$transaction(async (tx) => {
        let totalAmount = 0;
        const descriptionParts: string[] = [];

        for (const item of items) {
          // Produto precisa ser da empresa do usuário (antes buscava só pelo id: dava pra vender produto de outra empresa)
          const product = await tx.product.findFirst({ where: { id: item.productId, organizationId } });
          if (!product) throw new CheckoutError('Produto não encontrado.');

          if (product.type === 'GOOD') {
            // Baixa condicional: só desconta se ainda houver estoque. Evita estoque negativo com duas vendas ao mesmo tempo.
            const res = await tx.product.updateMany({
              where: { id: product.id, organizationId, stockQuantity: { gte: item.quantity } },
              data: { stockQuantity: { decrement: item.quantity } }
            });
            if (res.count === 0) throw new CheckoutError(`Estoque insuficiente para ${product.name}. Restam ${product.stockQuantity}.`);
          }

          totalAmount += Number(product.price) * item.quantity;
          descriptionParts.push(`${item.quantity}x ${product.name}`);
        }

        await tx.financialRecord.create({
          data: {
            type: 'INCOME',
            amount: totalAmount,
            description: `Venda PDV [${paymentMethod}]: ${descriptionParts.join(', ')}`,
            date: new Date(),
            category: 'Vendas',
            status: 'PAID',
            clientId: clientId || null,
            organizationId
          }
        });
      });
    } catch (err) {
      if (err instanceof CheckoutError) return reply.status(400).send({ message: err.message });
      throw err;
    }

    return reply.status(201).send({ message: 'Venda realizada!' });
  });

  app.withTypeProvider<ZodTypeProvider>().post('/products/batch', {
    schema: {
      body: z.array(z.object({
        name: z.string(),
        price: z.number(),
        stockQuantity: z.number().default(0),
        type: z.enum(['GOOD', 'SERVICE']).default('GOOD')
      }))
    }
  }, async (request, reply) => {
    const products = request.body;
    // @ts-ignore
    const { organizationId } = request.user;

    await prisma.product.createMany({
      data: products.map(p => ({
        ...p,
        organizationId
      }))
    });

    return reply.status(201).send({ message: `${products.length} itens importados!` });
  });

  // Resumo de Vendas do Dia (Para Sincronização)
  app.withTypeProvider<ZodTypeProvider>().get('/sales/summary', async (request, reply) => {
    // @ts-ignore
    const { organizationId } = request.user;

    // Define o intervalo de tempo
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    //  Busca todas as receitas de Venda PDV de hoje
    const sales = await prisma.financialRecord.findMany({
      where: {
        organizationId,
        date: { gte: startOfDay, lte: endOfDay },
        description: { contains: 'Venda PDV' } // Filtra só o que veio do caixa
      }
    });

    // Processa o texto para somar os itens
    const summary: Record<string, number> = {};

    sales.forEach(sale => {
      // Remove o prefixo "Venda PDV [Metodo]: " para sobrar só os itens
      const itemsPart = sale.description.split(': ')[1]; 
      if (!itemsPart) return;

      const items = itemsPart.split(', ');

      items.forEach(itemStr => {
        // Regex para separar "2" de "Shampoo"
        const match = itemStr.match(/^(\d+)x\s(.+)$/);
        if (match) {
          const qtd = parseInt(match[1]);
          const name = match[2];

          if (!summary[name]) summary[name] = 0;
          summary[name] += qtd;
        }
      });
    });

    //Formata para devolver uma lista bonita
    const result = Object.entries(summary).map(([product, quantity]) => ({
      product,
      quantity
    })).sort((a, b) => b.quantity - a.quantity); // Mais vendidos primeiro

    return result;
  });
}

class CheckoutError extends Error {}
