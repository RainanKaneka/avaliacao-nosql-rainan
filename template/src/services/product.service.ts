import mongoose, { FilterQuery } from 'mongoose';
import { Category } from '../models/category.model';
import { Product } from '../models/product.model';
import { HttpError } from '../utils/http-error';
import { buildPaginationMeta, parsePagination } from '../utils/pagination';
import { buildProductFilter as buildSafeProductFilter } from '../utils/query-builders';

function assertPlainObject(data: unknown): asserts data is Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'Corpo da requisição inválido: envie um objeto JSON.');
  }
  for (const key of Object.keys(data as Record<string, unknown>)) {
    if (key.startsWith('$') || key.includes('.')) {
      throw new HttpError(400, 'Operadores MongoDB arbitrários não são permitidos no corpo da requisição.');
    }
  }
}

function assertValidObjectId(id: string, fieldName = 'ID'): void {
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `${fieldName} inválido.`);
  }
}

function validateNome(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'O campo nome é obrigatório e deve ser uma string.');
  }
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    throw new HttpError(400, 'O campo nome deve ter entre 2 e 100 caracteres.');
  }
  return trimmed;
}

function validateDescricao(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'O campo descricao deve ser uma string.');
  }
  const trimmed = value.trim();
  if (trimmed.length > 500) {
    throw new HttpError(400, 'O campo descricao deve ter no máximo 500 caracteres.');
  }
  return trimmed;
}

function validatePreco(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new HttpError(400, 'O campo preco é obrigatório e deve ser um número maior ou igual a zero.');
  }
  return value;
}

function validateEstoque(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, 'O campo estoque deve ser um número inteiro maior ou igual a zero.');
  }
  return value;
}

function validateTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new HttpError(400, 'O campo tags deve ser um array de strings.');
  }
  if (value.length > 20) {
    throw new HttpError(400, 'O campo tags aceita no máximo 20 itens.');
  }
  return value.map((tag) => {
    if (typeof tag !== 'string' || tag.trim().length === 0 || tag.trim().length > 50) {
      throw new HttpError(400, 'Cada tag deve ser uma string não vazia de até 50 caracteres.');
    }
    return tag.trim();
  });
}

function handleMongooseError(err: unknown): never {
  if (err instanceof HttpError) {
    throw err;
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const messages = Object.values(err.errors)
      .map((item) => item.message)
      .join(' ');
    throw new HttpError(400, messages || 'Dados inválidos para o produto.');
  }
  if (err instanceof mongoose.Error.CastError) {
    throw new HttpError(400, `Valor inválido para o campo ${err.path}.`);
  }
  throw err;
}

// TODO 2 – Implementação de criação e consulta por ID.
export async function createProduct(data: Record<string, unknown>) {
  assertPlainObject(data);

  const nome = validateNome(data.nome);
  const preco = validatePreco(data.preco);

  if (data.categoriaId === undefined || typeof data.categoriaId !== 'string') {
    throw new HttpError(400, 'O campo categoriaId é obrigatório e deve ser um ObjectId válido.');
  }
  const categoriaId = data.categoriaId.trim();
  assertValidObjectId(categoriaId, 'categoriaId');

  const categoryExists = await Category.exists({ _id: categoriaId });
  if (!categoryExists) {
    throw new HttpError(404, 'Categoria informada não encontrada.');
  }

  const payload: Record<string, unknown> = {
    nome,
    preco,
    categoriaId,
  };

  if (data.descricao !== undefined) {
    payload.descricao = validateDescricao(data.descricao);
  }
  if (data.estoque !== undefined) {
    payload.estoque = validateEstoque(data.estoque);
  } else {
    payload.estoque = 0;
  }
  if (data.ativo !== undefined) {
    if (typeof data.ativo !== 'boolean') {
      throw new HttpError(400, 'O campo ativo deve ser booleano.');
    }
    payload.ativo = data.ativo;
  }
  if (data.tags !== undefined) {
    payload.tags = validateTags(data.tags);
  }

  try {
    return await Product.create(payload);
  } catch (err) {
    handleMongooseError(err);
  }
}

export async function getProductById(id: string) {
  assertValidObjectId(id, 'ID de produto');
  const product = await Product.findById(id);
  if (!product) {
    throw new HttpError(404, 'Produto não encontrado.');
  }
  return product;
}

// TODO 3 – Construção segura de filtros somente com parâmetros permitidos.
export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  return buildSafeProductFilter(query);
}

// TODO 4 – Atualização com $set e $inc (estoqueDelta) e desativação (soft delete).
export async function updateProduct(id: string, data: Record<string, unknown>) {
  assertValidObjectId(id, 'ID de produto');
  assertPlainObject(data);

  if (data.estoque !== undefined && data.estoqueDelta !== undefined) {
    throw new HttpError(400, 'Informe apenas estoque ou estoqueDelta, não ambos na mesma requisição.');
  }

  const setFields: Record<string, unknown> = {};
  const incFields: Record<string, number> = {};

  if (data.nome !== undefined) {
    setFields.nome = validateNome(data.nome);
  }
  if (data.descricao !== undefined) {
    setFields.descricao = validateDescricao(data.descricao);
  }
  if (data.preco !== undefined) {
    setFields.preco = validatePreco(data.preco);
  }
  if (data.estoque !== undefined) {
    setFields.estoque = validateEstoque(data.estoque);
  }
  if (data.ativo !== undefined) {
    if (typeof data.ativo !== 'boolean') {
      throw new HttpError(400, 'O campo ativo deve ser booleano.');
    }
    setFields.ativo = data.ativo;
  }
  if (data.tags !== undefined) {
    setFields.tags = validateTags(data.tags);
  }
  if (data.categoriaId !== undefined) {
    if (typeof data.categoriaId !== 'string') {
      throw new HttpError(400, 'O campo categoriaId deve ser um ObjectId válido.');
    }
    const categoriaId = data.categoriaId.trim();
    assertValidObjectId(categoriaId, 'categoriaId');
    const categoryExists = await Category.exists({ _id: categoriaId });
    if (!categoryExists) {
      throw new HttpError(404, 'Categoria informada não encontrada.');
    }
    setFields.categoriaId = categoriaId;
  }

  let estoqueDelta: number | undefined;
  if (data.estoqueDelta !== undefined) {
    if (typeof data.estoqueDelta !== 'number' || !Number.isInteger(data.estoqueDelta)) {
      throw new HttpError(400, 'O campo estoqueDelta deve ser um número inteiro.');
    }
    estoqueDelta = data.estoqueDelta;
    incFields.estoque = estoqueDelta;
  }

  if (Object.keys(setFields).length === 0 && Object.keys(incFields).length === 0) {
    throw new HttpError(400, 'Nenhum campo permitido foi informado para atualização.');
  }

  const existing = await Product.findById(id);
  if (!existing) {
    throw new HttpError(404, 'Produto não encontrado.');
  }

  if (estoqueDelta !== undefined && existing.estoque + estoqueDelta < 0) {
    throw new HttpError(400, 'Operação recusada: o estoque resultante não pode ser negativo.');
  }

  const updateOps: Record<string, unknown> = {};
  if (Object.keys(setFields).length > 0) {
    updateOps.$set = setFields;
  }
  if (Object.keys(incFields).length > 0) {
    updateOps.$inc = incFields;
  }

  try {
    const updated = await Product.findByIdAndUpdate(id, updateOps, {
      new: true,
      runValidators: true,
    });
    if (!updated) {
      throw new HttpError(404, 'Produto não encontrado.');
    }
    return updated;
  } catch (err) {
    handleMongooseError(err);
  }
}

export async function deleteProduct(id: string) {
  assertValidObjectId(id, 'ID de produto');

  // Solução de referência: desativa o produto (ativo=false), preservando o documento para histórico.
  const deactivated = await Product.findByIdAndUpdate(
    id,
    { $set: { ativo: false } },
    { new: true, runValidators: true },
  );

  if (!deactivated) {
    throw new HttpError(404, 'Produto não encontrado.');
  }

  return deactivated;
}

// TODO 5 – Listagem com filtros permitidos, paginação (limit máximo 50) e ordenação estável.
export async function listProducts(query: Record<string, unknown>) {
  const filter = buildProductFilter(query);
  const { page, limit, skip, sort } = parsePagination(query.page, query.limit);

  const [items, total] = await Promise.all([
    Product.find(filter).sort(sort).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);

  return {
    items,
    ...buildPaginationMeta(page, limit, total),
  };
}

// TODO 6 – Relatório agregado de estoque por categoria via Aggregation Framework.
export async function stockByCategory() {
  return Product.aggregate([
    { $match: { ativo: true } },
    {
      $group: {
        _id: '$categoriaId',
        quantidadeProdutos: { $sum: 1 },
        totalEstoque: { $sum: '$estoque' },
        valorTotalEstoque: { $sum: { $multiply: ['$preco', '$estoque'] } },
      },
    },
    {
      $lookup: {
        from: 'categories',
        localField: '_id',
        foreignField: '_id',
        as: 'categoria',
      },
    },
    {
      $unwind: {
        path: '$categoria',
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        _id: 0,
        categoriaId: '$_id',
        categoriaNome: { $ifNull: ['$categoria.nome', 'Sem categoria'] },
        quantidadeProdutos: 1,
        totalEstoque: 1,
        valorTotalEstoque: { $round: ['$valorTotalEstoque', 2] },
      },
    },
    {
      $sort: {
        valorTotalEstoque: -1,
        categoriaNome: 1,
      },
    },
  ]);
}
